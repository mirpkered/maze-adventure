import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganicTraceSession, ORGANIC_INK_SAMPLE_DISTANCE } from '../src/organic-tracing.js';
import { createTraceSession } from '../src/tracing.js';
import { getPlayableShapes, getShape } from '../src/shapes.js';
import {
  createPolarCircleMaze, getPolarCircleSolutionPolyline, hydratePolarCircleMaze,
  polarPointToSvg, serializePolarCircleMaze, validatePolarCircleMaze,
  POLAR_CIRCLE_CONSTANTS as constants, POLAR_CIRCLE_DENSITY_PROFILES,
} from '../src/polar-maze.js';
import { createIncrementalInkPathBuffer } from '../src/incremental-ink.js';
import { createCircleMotionMetrics } from '../src/circle-motion-metrics.js';
import { createCircleMovementCapture } from '../src/circle-movement-capture.js';
import { createSteeringController } from '../src/continuous-steering.js';
import { nearestRenderedWall, nearestRenderedCenterlineWall, POLAR_RENDER_REFERENCE, readRenderedCircleWalls,
  referenceMovementCollision } from '../scripts/polar-geometry-reference.mjs';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function replaySolution(maze) {
  const session = createOrganicTraceSession(maze);
  assert.equal(session.beginSteering(51), true);
  const points = getPolarCircleSolutionPolyline(maze);
  for (let index = 1; index < points.length; index++) {
    const target = points[index], before = { ...session.position };
    const result = session.steer(51, { x: target.x - before.x, y: target.y - before.y });
    assert.equal(result.blocked, false, `seed ${maze.seed} blocked before exit at sample ${index}: ${result.reason}`);
    if (index < points.length - 1) assert.equal(result.complete, false, 'The exit cell and boundary approach do not complete the maze.');
    else assert.equal(result.complete, true, 'Only the final outward portal crossing completes.');
  }
  assert.equal(session.diagnostics.completionCommitted, true);
  assert.equal(session.position.x, maze.exit.outside.x);
  assert.equal(session.position.y, maze.exit.outside.y);
  return session;
}

test('public Circle is a deterministic polar-sector maze, not the Phase 4D tube network', () => {
  const circle = getShape('circle');
  const first = circle.generator(Math.random, 601, 'chosen');
  const repeat = circle.generator(Math.random, 601, 'chosen');
  const other = circle.generator(Math.random, 602, 'chosen');
  assert.equal(first.geometry.model, 'polar-annular-sectors-v1');
  assert.equal(first.nodes.length, 85);
  assert.deepEqual(first.geometry.ringRadii, [0.17, 0.32, 0.47, 0.62, 0.77, 0.92, 1.07]);
  assert.deepEqual(first.geometry.sectorCounts, [6, 6, 12, 12, 24, 24]);
  assert.equal(first.geometry.densityProfile, 'six-band-balanced');
  assert.equal(first.layoutFingerprint, repeat.layoutFingerprint);
  assert.notEqual(first.layoutFingerprint, other.layoutFingerprint);
  assert.equal(validatePolarCircleMaze(first), true);
  assert.equal(first.quality.cycleRank, 2);
  assert.equal(first.quality.exitInternalDegree, 1);
  assert.equal(first.quality.exitGatedCells, 0);
  assert.ok(first.quality.meaningfulDecisions >= 3);
  assert.ok(first.quality.ringTransitions >= 3);
  assert.ok(Math.abs(first.quality.minimumUsableCenterWidth - constants.minimumClearance) < 1e-12,
    'the six-band profile reports its rendered-footprint legal center width');
  assert.equal(first.geometry.radius, 1.07);
  assert.ok(Math.abs(first.exit.outside.x - first.exit.position.x - first.exit.direction.x * 0.06) < 1e-12);
  assert.equal(POLAR_CIRCLE_DENSITY_PROFILES.phase5Baseline.sectorCounts.reduce((sum, count) => sum + count, 1), 61);
  assert.equal(POLAR_CIRCLE_DENSITY_PROFILES.sevenBandExperimental.expectedPlayable, false);
  assert.equal(POLAR_CIRCLE_DENSITY_PROFILES.eightBandExperimental.expectedPlayable, false);
  assert.ok(getPlayableShapes().filter(shape => shape.id === 'circle').length === 1);
  assert.equal(getPlayableShapes().some(shape => shape.id === 'organic-circle'), false);
  assert.equal(getShape('circle').fallbackGenerator().mazeFormat, 'shaped');
});

test('polar topology is connected and reciprocal across same-ring, wraparound, center, and doubled rings', () => {
  const maze = createPolarCircleMaze({ seed: 47 });
  const seen = new Set([0]), queue = [0];
  for (let i = 0; i < queue.length; i++) for (const next of maze.graph[queue[i]]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  assert.equal(seen.size, 85);
  for (let cell = 0; cell < maze.graph.length; cell++) {
    assert.equal(new Set(maze.graph[cell]).size, maze.graph[cell].length);
    for (const next of maze.graph[cell]) assert.ok(maze.graph[next].includes(cell));
  }
  assert.ok(maze.edges.some(edge => edge.kind === 'sector' && (maze.nodes[edge.a].sector === 0 || maze.nodes[edge.b].sector === 0)), 'The angular wrap edge is represented.');
  assert.ok(maze.edges.some(edge => edge.kind === 'center'));
  assert.ok(maze.edges.some(edge => edge.kind === 'ring' && Math.abs(maze.nodes[edge.a].ring - maze.nodes[edge.b].ring) === 1));
});

test('the actual Circle adapter replays through the shared tracer and finishes only across its external portal', () => {
  for (const seed of [0, 1, 9, 37, 211]) {
    const maze = createPolarCircleMaze({ seed });
    const session = replaySolution(maze);
    assert.ok(session.stroke.length > 100);
    const inkAtFinish = session.stroke.length;
    const after = session.steer(51, { x: 0.1, y: 0 });
    assert.equal(after.moved, false);
    assert.equal(session.stroke.length, inkAtFinish);
  }
});

test('the actual Continuous Steering controller drives the polar Circle through every route turn to completion', () => {
  const maze = getShape('circle').generator(Math.random, 73, 'chosen');
  const controller = createSteeringController(), trace = createTraceSession(maze), pointer = 73;
  controller.setSpeedProfile('shape:circle', maze.unitsPerSecond);
  assert.equal(controller.begin(pointer, { x: 160, y: 160 }), true);
  assert.equal(trace.beginSteering(pointer), true);
  let timestamp = 0, completed = 0, frames = 0;
  controller.advance(pointer, timestamp);
  for (const target of getPolarCircleSolutionPolyline(maze).slice(1)) {
    let remaining = dist(trace.position, target);
    while (remaining > 1e-7 && !trace.diagnostics.completionCommitted) {
      const dx = target.x - trace.position.x, dy = target.y - trace.position.y;
      const length = Math.hypot(dx, dy), seconds = Math.min(1 / 60, length / maze.unitsPerSecond);
      controller.update(pointer, { x: 160 + dx / length * 76, y: 160 + dy / length * 76 });
      timestamp += seconds * 1000;
      const delta = controller.advance(pointer, timestamp);
      assert.ok(Math.hypot(delta.x, delta.y) <= maze.unitsPerSecond * seconds + 1e-9);
      const result = trace.steer(pointer, delta);
      frames++;
      assert.equal(result.blocked, false, `polar route frame ${frames}: ${result.reason}`);
      if (result.complete) { completed++; controller.end(pointer); trace.end(pointer); }
      remaining = dist(trace.position, target);
    }
  }
  assert.ok(frames > 300);
  assert.equal(completed, 1);
  assert.equal(trace.diagnostics.completionCommitted, true);
  const inkAtFinish = trace.stroke.length, endpoint = { ...trace.position };
  assert.equal(controller.advance(pointer, timestamp + 16).active, false);
  assert.equal(trace.steer(pointer, { x: 0.1, y: 0.1 }).moved, false);
  assert.equal(trace.stroke.length, inkAtFinish);
  assert.deepEqual(trace.position, endpoint);
});

test('closed polar walls stop swept movement and same-touch redirection remains available', () => {
  const maze = createPolarCircleMaze({ seed: 12 });
  let probe = null;
  for (const segment of maze.geometry.collisionSegments) {
    const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y, length = Math.hypot(dx, dy);
    if (length < 1e-8) continue;
    const midpoint = { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
    const normal = { x: -dy / length, y: dx / length };
    for (const offset of [0.055, 0.065, 0.08]) {
      const start = { x: midpoint.x + normal.x * offset, y: midpoint.y + normal.y * offset };
      const blocked = { x: midpoint.x - normal.x * offset, y: midpoint.y - normal.y * offset };
      if (Math.hypot(start.x, start.y) < 0.89 && Math.hypot(blocked.x, blocked.y) < 0.89
        && maze.geometry.isLegalPoint(start) && !maze.geometry.isLegalPoint(blocked)) { probe = { start, blocked, normal }; break; }
    }
    if (probe) break;
  }
  assert.ok(probe, 'A closed wall has legal approach space on one side.');
  const session = createOrganicTraceSession({ ...maze, start: probe.start }, { collectMetrics: true });
  session.beginSteering(8);
  const blocked = session.steer(8, { x: probe.blocked.x - probe.start.x, y: probe.blocked.y - probe.start.y });
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.complete, false);
  assert.equal(blocked.collision.wallType === 'radial-wall' || blocked.collision.wallType === 'arc-wall', true);
  assert.ok(blocked.collision.wallId);
  assert.ok(blocked.collision.requiredCenterClearance > constants.pencilOuterRadius);
  const acceptedBefore = session.stroke.length;
  const inkAtContact = session.stroke.length, contact = { ...session.position };
  const repeatedBlock = session.steer(8, { x: probe.blocked.x - probe.start.x, y: probe.blocked.y - probe.start.y });
  assert.equal(repeatedBlock.blocked, true);
  assert.deepEqual(session.position, contact, 'repeated pressure does not oscillate away from the contact point');
  assert.equal(session.stroke.length, inkAtContact, 'blocked frames do not append duplicate ink');
  const redirected = session.steer(8, { x: probe.normal.x * 0.01, y: probe.normal.y * 0.01 });
  assert.equal(redirected.blocked, false);
  assert.equal(redirected.moved, true);
  assert.ok(session.stroke.length > acceptedBefore);
  assert.equal(redirected.recovered, true, 'a legal separating movement immediately leaves contact without lifting');
  assert.ok(blocked.movementMetrics.geometryQueries >= 2);
});

test('tracer timing and geometry counters are opt-in for QA and can be toggled during a session', () => {
  const maze = createPolarCircleMaze({ seed: 37 });
  const trace = createOrganicTraceSession(maze);
  trace.beginSteering(28);
  trace.steer(28, { x: 0.01, y: 0 });
  assert.equal(trace.diagnostics.movementMetrics, null, 'ordinary gameplay does not collect per-move performance counters');
  trace.setMetricsEnabled(true);
  trace.steer(28, { x: 0.01, y: 0 });
  assert.ok(trace.diagnostics.movementMetrics.geometryQueries > 0);
  assert.ok(trace.diagnostics.movementMetrics.geometryQueryMs >= 0);
  trace.setMetricsEnabled(false);
  assert.equal(trace.diagnostics.movementMetrics, null, 'turning QA metrics off clears the last instrumented sample');
});

test('Circle permanent ink follows accepted 120 Hz movement samples without changing the authoritative pencil path', () => {
  const maze = createPolarCircleMaze({ seed: 41 });
  const centerStart = { ...maze, start: { x: 0, y: 0 } };
  const updated = createOrganicTraceSession(centerStart);
  const previous = createOrganicTraceSession(centerStart, { inkSampleDistance: 0.004 });
  assert.equal(ORGANIC_INK_SAMPLE_DISTANCE, 0.0025);
  assert.equal(updated.beginSteering(120), true);
  assert.equal(previous.beginSteering(120), true);
  for (let frame = 0; frame < 30; frame++) {
    const delta = { x: 0.42 / 120, y: 0 };
    const next = updated.steer(120, delta), old = previous.steer(120, delta);
    assert.equal(next.blocked, false, `new threshold accepts center passage frame ${frame}`);
    assert.equal(old.blocked, false, `previous threshold accepts center passage frame ${frame}`);
  }
  assert.ok(Math.abs(updated.position.x - 0.105) < 1e-12);
  assert.deepEqual(updated.position, previous.position, 'ink resampling does not change the accepted pencil endpoint');
  assert.equal(updated.stroke.length, 31, 'all accepted 120 Hz points appear in permanent ink');
  assert.equal(previous.stroke.length, 16, 'the prior 0.004 threshold only sampled every other 120 Hz point');
  assert.ok(updated.stroke.every(point => maze.geometry.isLegalPoint(point)), 'every new ink point remains inside authoritative collision geometry');
  assert.equal(updated.path.length, previous.path.length, 'canonical route sampling is unchanged');
  updated.end(120); previous.end(120);
});

test('swept collision blocks crossing a wall even when the far-side destination is individually legal', () => {
  const maze = createPolarCircleMaze({ seed: 0 });
  let candidate = null;
  for (const segment of maze.geometry.collisionSegments) {
    const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y, length = Math.hypot(dx, dy);
    if (length < 0.075) continue;
    const middle = { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
    const normal = { x: -dy / length, y: dx / length };
    for (const offset of [0.055, 0.075]) {
      const from = { x: middle.x + normal.x * offset, y: middle.y + normal.y * offset };
      const to = { x: middle.x - normal.x * offset, y: middle.y - normal.y * offset };
      if (Math.hypot(from.x, from.y) < 0.87 && Math.hypot(to.x, to.y) < 0.87
        && maze.geometry.isLegalPoint(from) && maze.geometry.isLegalPoint(to) && !maze.geometry.isLegalPoint(middle)) {
        candidate = { from, to }; break;
      }
    }
    if (candidate) break;
  }
  assert.ok(candidate, 'Find a closed internal wall separating two legal regions.');
  const trace = createOrganicTraceSession({ ...maze, start: candidate.from });
  trace.beginSteering(10);
  const result = trace.steer(10, { x: candidate.to.x - candidate.from.x, y: candidate.to.y - candidate.from.y });
  assert.equal(result.blocked, true);
  assert.equal(result.complete, false);
  assert.ok(Math.hypot(trace.position.x - candidate.to.x, trace.position.y - candidate.to.y) > 0.02, 'The endpoint stays on the starting side of the wall.');
});

test('polar solution backtracking stays legal and permanently appends ink', () => {
  const maze = createPolarCircleMaze({ seed: 37 });
  const points = getPolarCircleSolutionPolyline(maze);
  const trace = createOrganicTraceSession(maze);
  trace.beginSteering(18);
  const turnbackAt = Math.floor((points.length - 2) * 0.6);
  for (let index = 1; index <= turnbackAt; index++) {
    const target = points[index], result = trace.steer(18, { x: target.x - trace.position.x, y: target.y - trace.position.y });
    assert.equal(result.blocked, false, `solution segment ${index}`);
    assert.equal(result.complete, false);
  }
  const inkBeforeBacktrack = trace.stroke.length;
  for (let index = turnbackAt - 1; index >= 0; index--) {
    const target = points[index], result = trace.steer(18, { x: target.x - trace.position.x, y: target.y - trace.position.y });
    assert.equal(result.blocked, false, `backtrack segment ${index}`);
    assert.equal(result.complete, false);
  }
  assert.ok(Math.hypot(trace.position.x - maze.start.x, trace.position.y - maze.start.y) < 1e-6);
  assert.ok(trace.stroke.length > inkBeforeBacktrack, 'Retracing retains the outbound pencil marks and appends the return route.');
});

test('the designated exit is the only exterior route and inward return from its cell stays legal', () => {
  const maze = createPolarCircleMaze({ seed: 99 });
  const session = createOrganicTraceSession(maze);
  session.beginSteering(3);
  const radial = maze.entrance.position;
  const length = Math.hypot(radial.x, radial.y);
  const outsideEntrance = { x: radial.x / length * (maze.geometry.radius + 0.08), y: radial.y / length * (maze.geometry.radius + 0.08) };
  const blocked = session.steer(3, { x: outsideEntrance.x - session.position.x, y: outsideEntrance.y - session.position.y });
  assert.equal(blocked.complete, false);
  assert.equal(session.diagnostics.completionCommitted, false);
  assert.ok(Math.hypot(session.position.x, session.position.y) <= maze.geometry.radius + 1e-6);
  const reverse = session.steer(3, { x: -radial.x / length * 0.02, y: -radial.y / length * 0.02 });
  assert.equal(reverse.complete, false);
});

test('worker transfer restores authoritative polar collision queries and exact wall paths', () => {
  const original = createPolarCircleMaze({ seed: 820 });
  const hydrated = hydratePolarCircleMaze(structuredClone(serializePolarCircleMaze(original)));
  assert.equal(hydrated.layoutFingerprint, original.layoutFingerprint);
  assert.deepEqual(hydrated.geometry.svgWallPaths, original.geometry.svgWallPaths);
  assert.deepEqual(hydrated.geometry.collisionSegments, original.geometry.collisionSegments);
  assert.equal(hydrated.geometry.isLegalPoint(original.start), true);
  assert.equal(hydrated.geometry.nearestWallAt(original.start).wallId, original.geometry.nearestWallAt(original.start).wallId);
  assert.equal(validatePolarCircleMaze(hydrated), true);
  assert.equal(replaySolution(hydrated).diagnostics.completionCommitted, true);
});

test('an independent analytic reader of rendered SVG arcs and walls accepts open route and off-center movement', () => {
  for (const seed of [0, 37, 211]) {
    const maze = createPolarCircleMaze({ seed }), walls = readRenderedCircleWalls(maze);
    const solution = getPolarCircleSolutionPolyline(maze);
    for (let index = 1; index < solution.length; index++) {
      const reference = referenceMovementCollision(solution[index - 1], solution[index], walls, POLAR_RENDER_REFERENCE.markerRadiusWorld);
      assert.equal(reference.blocked, false, `seed ${seed}, route segment ${index} clears actual rendered wall stroke`);
    }
    let acceptedNearWall = false;
    for (const wall of walls.filter(candidate => candidate.kind === 'line')) {
      const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y, length = Math.hypot(dx, dy);
      if (length < 0.06) continue;
      const normal = { x: -dy / length, y: dx / length }, tangent = { x: dx / length, y: dy / length };
      const midpoint = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
      for (const sign of [-1, 1]) {
        const gap = POLAR_RENDER_REFERENCE.markerRadiusWorld + wall.halfWidth + 0.001;
        const from = { x: midpoint.x + normal.x * gap * sign, y: midpoint.y + normal.y * gap * sign };
        const to = { x: from.x + tangent.x * 0.003, y: from.y + tangent.y * 0.003 };
        if (Math.hypot(from.x, from.y) > 0.9 || !maze.geometry.isLegalPoint(from)) continue;
        if (referenceMovementCollision(from, to, walls, POLAR_RENDER_REFERENCE.markerRadiusWorld).margin < 0.0001) continue;
        const trace = createTraceSession({ ...maze, start: from }); trace.beginSteering(seed + 700);
        const result = trace.steer(seed + 700, { x: to.x - from.x, y: to.y - from.y });
        assert.equal(result.blocked, false, `seed ${seed}: open movement parallel to wall ${wall.wallId} is accepted`);
        assert.equal(result.moved, true);
        trace.end(seed + 700);
        acceptedNearWall = true; break;
      }
      if (acceptedNearWall) break;
    }
    assert.equal(acceptedNearWall, true, `seed ${seed} can move off-center beside a visible wall`);
  }
});

test('polar wall-index distances match independent rendered centerlines within the actual arc chord bound', () => {
  for (const seed of [0, 106, 321]) {
    const maze = createPolarCircleMaze({ seed }), walls = readRenderedCircleWalls(maze), random = (() => {
      let value = seed + 1;
      return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
    })();
    for (let probe = 0; probe < 24; probe++) {
      const segment = maze.geometry.collisionSegments[Math.floor(random() * maze.geometry.collisionSegments.length)];
      const t = 0.1 + random() * 0.8, point = { x: segment.a.x + (segment.b.x - segment.a.x) * t,
        y: segment.a.y + (segment.b.y - segment.a.y) * t };
      const exact = nearestRenderedCenterlineWall(point, walls), indexed = maze.geometry.wallIndex.query(point, 0.14);
      if (exact.centerlineDistance > 0.14) continue;
      assert.ok(Math.abs(exact.centerlineDistance - indexed)
        <= constants.arcApproximationMargin + constants.svgPathRoundingMargin + 1e-7,
      `seed ${seed}, probe ${probe}: sampled collision query stays within analytic SVG arc approximation`);
    }
  }
});

test('bounded Circle movement capture retains replay-relevant numeric samples and collision identity', () => {
  const capture = createCircleMovementCapture(3);
  for (let index = 0; index < 5; index++) assert.equal(capture.record({
    elapsedMs: index * 16, frameIntervalMs: 16, inputX: 76, inputY: 0, fingerDisplacementPixels: 76,
    speedDemand: 1, requestedX: 0.007, requestedY: 0, acceptedX: index === 3 ? 0 : 0.007,
    acceptedY: 0, positionX: index * 0.007, positionY: 0, processingMs: 0.1,
    blocked: index === 3, collision: index === 3 ? { reason: 'curved-wall-collision', wallId: 'radial-4', wallType: 'radial-wall',
      contactPoint: { x: 0.021, y: 0 }, wallCenterDistance: 0.04, wallSurfaceDistance: 0.034 } : null,
  }), true);
  assert.equal(capture.length, 3);
  const report = capture.snapshot;
  assert.equal(report.bounded, true);
  assert.deepEqual(report.samples.map(sample => sample.elapsedMs), [32, 48, 64]);
  assert.equal(report.samples[1].collision.wallId, 'radial-4');
  assert.deepEqual(report.samples[1].collision.contactX, 0.021);
  assert.equal(capture.record({ elapsedMs: Infinity }), false);
});

test('actual Circle controller and tracer travel comparable distance at 30, 60, 90, and 120 Hz', () => {
  const distances = [];
  for (const rate of [30, 60, 90, 120]) {
    const maze = createPolarCircleMaze({ seed: 92 }), trace = createTraceSession({ ...maze, start: { x: 0, y: 0 } });
    const controller = createSteeringController(), pointer = 990 + rate;
    controller.setSpeedProfile('circle-cadence', maze.unitsPerSecond);
    controller.begin(pointer, { x: 0, y: 0 }); trace.beginSteering(pointer); controller.update(pointer, { x: 76, y: 0 });
    controller.advance(pointer, 0);
    const frames = rate / 5; // exactly 200 ms, within the open center region
    for (let frame = 1; frame <= frames; frame++) {
      const delta = controller.advance(pointer, frame * 1000 / rate);
      const result = trace.steer(pointer, delta);
      assert.equal(result.blocked, false, `${rate} Hz cadence remains in open center geometry`);
    }
    distances.push(trace.position.x);
    controller.end(pointer); trace.end(pointer);
  }
  assert.ok(distances.every(distance => Math.abs(distance - 0.084) < 1e-10));
});

test('ink rendering updates bounded-size paths and carries the exact endpoint across chunks', () => {
  const buffer = createIncrementalInkPathBuffer({ maxPointsPerPath: 4 });
  const initial = buffer.append([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 0 }]);
  assert.equal(buffer.chunkCount, 2);
  assert.equal(initial.at(-1).index, 1);
  const chunks = buffer.snapshot;
  assert.match(chunks[0].d, /^M0\.00,0\.00 L1\.00,0\.00 L2\.00,0\.00 L3\.00,0\.00$/);
  assert.match(chunks[1].d, /^M3\.00,0\.00 L4\.00,0\.00 L5\.00,0\.00$/);
  const firstD = chunks[0].d;
  buffer.append([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 0 }, { x: 6, y: 0 }]);
  assert.equal(buffer.snapshot[0].d, firstD, 'Permanent completed chunks are not rebuilt.');
  assert.ok(buffer.snapshot[1].d.endsWith('L6.00,0.00'));
});

test('Circle motion diagnostics are bounded and summarize frame, collision, and ink costs', () => {
  const metrics = createCircleMotionMetrics(3);
  for (let index = 1; index <= 5; index++) metrics.record({
    frameProcessingMs: index, collisionQueryMs: index / 2, inkRenderMs: index / 4,
    requestedDistance: index / 10, acceptedDistance: index / 20, blocked: Number(index === 4), geometryQueries: index,
    frameIntervalMs: 16 + index, requestedSpeed: index / 5, acceptedSpeed: index / 10,
  });
  const report = metrics.snapshot;
  assert.equal(report.retainedSamples, 3);
  assert.equal(report.capacity, 3);
  assert.equal(report.frameProcessingMs.median, 4);
  assert.equal(report.frameProcessingMs.max, 5);
  assert.equal(report.collisionFrames, 1);
  assert.equal(report.geometryQueries, 12);
  assert.equal(report.frameIntervalMs.median, 20);
  assert.equal(report.requestedSpeed.max, 1);
  assert.equal(report.acceptedSpeed.max, 0.5);
  assert.equal(metrics.record({ frameProcessingMs: Infinity }), false);
});

test('polar maze preserves its transform and derives collision clearance from the visible marker, ink, walls, and approximation error', () => {
  const maze = createPolarCircleMaze({ seed: 321 });
  for (const size of [276.4, 331.6, 346.8, 378.8]) {
    const scale = size / (2 * maze.geometry.worldViewRadius);
    for (const point of [maze.start, maze.entrance.position, maze.exit.position, maze.exit.outside]) {
      const svg = polarPointToSvg(point, size);
      assert.ok(Math.abs(svg.x - (point.x + maze.geometry.worldViewRadius) * scale) < 1e-9);
      assert.ok(Math.abs(svg.y - (point.y + maze.geometry.worldViewRadius) * scale) < 1e-9);
    }
  }
  const expectedClearance = Math.max(constants.pencilOuterRadius, constants.inkRadius) + constants.wallHalfWidth
    + constants.arcApproximationMargin + constants.svgPathRoundingMargin + 1e-7;
  assert.ok(Math.abs(constants.requiredWallClearance - expectedClearance) < 1e-12);
  assert.ok(constants.pencilOuterRadius > constants.inkRadius, 'The marker including its outline is the largest moving visual footprint.');
  assert.ok(constants.minimumClearance > 0.068 && constants.minimumClearance < 0.069);
  assert.ok(constants.requiredWallClearance < constants.pencilRadius + constants.inkRadius + constants.wallHalfWidth,
    'overlapping pencil and ink radii are not added together');
  const point = maze.nodes[maze.solutionNodePath[0]];
  const clearance = maze.geometry.clearanceAt(point);
  assert.equal(clearance.wallDistance, Math.min(maze.geometry.wallIndex.query(point, clearance.diagnosticSearchRange), clearance.diagnosticSearchRange),
    'diagnostic wallDistance remains the closest centerline distance rather than the limiting stroke surface');
  assert.ok(clearance.requiredFootprint > constants.pencilOuterRadius);
  assert.ok(clearance.nearestWall?.wallId);
  assert.equal(clearance.diagnosticSearchRange, 0.14);
  assert.ok(clearance.wallDistance <= clearance.diagnosticSearchRange);
  assert.equal(maze.unitsPerSecond, 0.42, 'Circle keeps its documented world-space speed.');
  assert.equal(maze.geometry.svgBoundaryPaths.length, 22, 'only the entrance and exit sector openings interrupt the 24 outer wall segments.');
  const beyondExit = { x: maze.exit.outside.x + maze.exit.direction.x * 0.05, y: maze.exit.outside.y + maze.exit.direction.y * 0.05 };
  assert.equal(maze.geometry.isLegalPoint(beyondExit), false, 'the finish lane ends at a bounded distance outside the circle.');
});
