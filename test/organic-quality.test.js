import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganicCircleMaze, serializeOrganicCircleMaze, getOrganicSolutionPolyline, ORGANIC_CIRCLE_CONSTANTS as config } from '../src/organic-maze.js';
import { createTraceSession } from '../src/tracing.js';
import { measureOrganicRegions } from '../src/organic-quality.js';
import { requestOrganicCircleGeneration } from '../src/organic-generation-client.js';
import { createSteeringController } from '../src/continuous-steering.js';

const maze = createOrganicCircleMaze({ seed: 0, selectionMode: 'chosen' });

test('all curved passages permit off-center steering and reversible traversal with permanent ink', () => {
  let samples = 0, relievedJunctionPoints = 0;
  for (const edge of maze.geometry.edges) {
    const session = createTraceSession({ ...maze, start: edge.points[0] }); session.beginSteering(1);
    for (const point of edge.points.slice(1)) {
      const result = session.steer(1, { x: point.x-session.position.x, y: point.y-session.position.y });
      assert.equal(result.blocked, false); assert.equal(result.complete, false);
    }
    const ink = session.stroke.length;
    for (const point of [...edge.points].reverse().slice(1)) {
      assert.equal(session.steer(1, {x: point.x-session.position.x, y: point.y-session.position.y}).blocked, false);
    }
    assert.ok(session.stroke.length >= ink);
    for (let i = 1; i < edge.points.length-1; i++) {
      const a=edge.points[i-1], b=edge.points[i+1], p=edge.points[i];
      const length=Math.hypot(b.x-a.x,b.y-a.y), nx=-(b.y-a.y)/length, ny=(b.x-a.x)/length;
      for (const sign of [-1,1]) {
        const offset={x:p.x+sign*nx*0.02,y:p.y+sign*ny*0.02};
        assert.equal(maze.geometry.isLegalPoint(offset), true, 'entire pencil footprint fits 0.02 off center'); samples++;
      }
    }
  }
  for (const node of maze.nodes.filter(node=>node.degree===3)) {
    for (let y=-0.12;y<=0.12;y+=0.004) for(let x=-0.12;x<=0.12;x+=0.004) {
      const point={x:node.x+x,y:node.y+y};
      if (maze.geometry.distanceToPassage(point)>maze.geometry.legalRadius && maze.geometry.isLegalPoint(point)) {
        assert.ok(maze.geometry.wallClearance(point)>=config.pencilRadius+config.inkRadius+0.004-1e-8);
        relievedJunctionPoints++;
      }
    }
  }
  assert.ok(samples>500); assert.ok(relievedJunctionPoints>10, 'broad visible junction space is no longer rejected by individual-tube shrinkage');
});

test('region measurement is deterministic, nonmutating, and reports one substantial island', () => {
  const before=JSON.stringify(serializeOrganicCircleMaze(maze));
  const first=measureOrganicRegions(maze), repeated=measureOrganicRegions(maze);
  assert.deepEqual(first,repeated); assert.equal(JSON.stringify(serializeOrganicCircleMaze(maze)),before);
  assert.equal(first.enclosedRegionCount,1); assert.equal(first.tinyEnclosedRegions,0);
  assert.ok(first.interiorCoverage>30 && first.interiorCoverage<65);
  assert.ok(first.largestEnclosedArea>0.006);
});

test('contour clearance keeps the pencil footprint outside every visible wall after glancing and large steps', () => {
  for (const edge of maze.geometry.edges.filter((_,i)=>i%3===0)) {
    const session=createTraceSession({...maze,start:edge.points[Math.floor(edge.points.length/2)]}); session.beginSteering(3);
    for(let i=0;i<16;i++) {
      const angle=i*Math.PI/8, result=session.steer(3,{x:Math.cos(angle)*0.8,y:Math.sin(angle)*0.8});
      assert.equal(result.complete,false);
      for(const point of session.stroke) assert.equal(maze.geometry.isLegalPoint(point,1e-6),true);
      if(result.blocked) assert.ok(session.diagnostics.clearance.wallDistance>=config.pencilRadius+config.inkRadius+0.004-1e-6);
    }
    session.cancel(3); const endpoint={...session.position};
    assert.equal(session.steer(3,{x:0.1,y:0.1}).moved,false); assert.deepEqual(session.position,endpoint);
  }
});

class FakeWorker {
  static instances=[];
  constructor(){this.listeners={};this.terminated=false;FakeWorker.instances.push(this);}
  addEventListener(type,handler){this.listeners[type]=handler;}
  postMessage(message){this.request=message;}
  terminate(){this.terminated=true;}
  respond(data){this.listeners.message({data});}
}
test('canceled worker requests ignore late payloads and cannot overwrite a newer maze', async () => {
  const old=requestOrganicCircleGeneration(0,'chosen',{WorkerClass:FakeWorker}); const first=FakeWorker.instances.at(-1);
  const rejected=assert.rejects(old.promise,{name:'AbortError'});
  assert.equal(old.cancel(),true); await rejected; assert.equal(first.terminated,true);
  const current=requestOrganicCircleGeneration(0,'chosen',{WorkerClass:FakeWorker}); const worker=FakeWorker.instances.at(-1);
  first.respond({requestId:first.request.requestId,maze:serializeOrganicCircleMaze(maze)});
  worker.respond({requestId:'unrelated',error:'must be ignored'});
  worker.respond({requestId:worker.request.requestId,maze:structuredClone(serializeOrganicCircleMaze(maze))});
  const hydrated=await current.promise; assert.equal(hydrated.layoutFingerprint,maze.layoutFingerprint); assert.equal(worker.terminated,true);
  assert.equal(current.cancel(),false);
  const trace=createTraceSession(hydrated);trace.beginSteering(4);
  for(const p of getOrganicSolutionPolyline(hydrated).slice(1)) { const result=trace.steer(4,{x:p.x-trace.position.x,y:p.y-trace.position.y});assert.equal(result.blocked,false);if(result.complete)break; }
  assert.equal(trace.diagnostics.completionCommitted,true);
});

test('worker errors and unavailable workers preserve failure rather than fabricate a maze', async () => {
  await assert.rejects(requestOrganicCircleGeneration(0,'chosen',{WorkerClass:null}).promise,/unavailable/);
  const request=requestOrganicCircleGeneration(0,'chosen',{WorkerClass:FakeWorker}),worker=FakeWorker.instances.at(-1);
  worker.respond({requestId:worker.request.requestId,error:'geometry rejected'});
  await assert.rejects(request.promise,/geometry rejected/); assert.equal(worker.terminated,true);
});


test('a worker postMessage failure terminates the allocated worker', async () => {
  class ThrowingWorker extends FakeWorker { postMessage() { throw new Error('transfer failed'); } }
  const request = requestOrganicCircleGeneration(0,'chosen',{WorkerClass:ThrowingWorker});
  await assert.rejects(request.promise,/transfer failed/);
  assert.equal(FakeWorker.instances.at(-1).terminated,true);
  assert.equal(request.cancel(),false);
});


test('actual Steering controller drives the organic solution through curves and stops on completion', () => {
  const controller=createSteeringController(), trace=createTraceSession(maze), pointer=91;
  controller.setSpeedProfile('shape:circle',maze.unitsPerSecond);
  assert.equal(controller.settings.deadZonePixels,10);
  assert.equal(controller.settings.maxDeflectionPixels,76);
  assert.equal(controller.settings.speedResponseExponent,1.15);
  assert.equal(controller.settings.maxFrameSeconds,0.05);
  controller.begin(pointer,{x:150,y:150}); trace.beginSteering(pointer); controller.advance(pointer,0);
  let timestamp=0,completions=0,frames=0;
  for(const target of getOrganicSolutionPolyline(maze).slice(1)) {
    let distance=Math.hypot(target.x-trace.position.x,target.y-trace.position.y);
    while(distance>1e-7 && !trace.diagnostics.completionCommitted) {
      const dx=target.x-trace.position.x,dy=target.y-trace.position.y;
      controller.update(pointer,{x:150+dx/distance*76,y:150+dy/distance*76});
      timestamp+=Math.min(1/60,distance/maze.unitsPerSecond)*1000;
      const delta=controller.advance(pointer,timestamp);
      assert.ok(Math.hypot(delta.x,delta.y)<=maze.unitsPerSecond/60+1e-9);
      const result=trace.steer(pointer,delta); frames++;
      assert.equal(result.blocked,false);
      if(result.complete){completions++;controller.end(pointer);trace.end(pointer);}
      distance=Math.hypot(target.x-trace.position.x,target.y-trace.position.y);
    }
    if(trace.diagnostics.completionCommitted)break;
  }
  assert.ok(frames>300); assert.equal(completions,1); assert.equal(controller.active,false);
  const ink=trace.stroke.length,position={...trace.position};
  assert.equal(controller.advance(pointer,timestamp+1000).active,false);
  assert.equal(trace.steer(pointer,{x:.1,y:.1}).moved,false);
  assert.equal(trace.stroke.length,ink);assert.deepEqual(trace.position,position);
});
