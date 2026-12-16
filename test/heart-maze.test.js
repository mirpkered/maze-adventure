import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraceSession } from '../src/tracing.js';
import { getShape, getPlayableShapes } from '../src/shapes.js';
import {
  createHeartMaze, getHeartPassagePolyline, getHeartSolutionPolyline, heartBoundaryPoint, heartPointToSvg,
  serializeHeartMaze, hydrateHeartMaze, HEART_MAZE_CONSTANTS, validateHeartMaze,
} from '../src/heart-maze.js';
import { createPolarCircleMaze } from '../src/polar-maze.js';
import { referenceHeartIsLegalPoint, referenceHeartSweepIsLegal, distanceToRenderedWall, pointInHeartPolygonForReference,
  measureRenderedCorridorWidths } from '../scripts/heart-collision-reference.mjs';
import { requestOrganicMazeGeneration } from '../src/organic-generation-client.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function replay(maze, pointer = 9) {
  const trace = createTraceSession(maze);
  assert.equal(trace.beginSteering(pointer), true);
  let completionEvents = 0;
  const points = getHeartSolutionPolyline(maze);
  for (let index = 1; index < points.length; index++) {
    const before = { ...trace.position }, target = points[index];
    const result = trace.steer(pointer, { x: target.x - before.x, y: target.y - before.y });
    assert.equal(result.blocked, false, `seed ${maze.seed} solution step ${index}: ${result.reason}`);
    if (result.complete) completionEvents++;
    if (index < points.length - 1) assert.equal(result.complete, false, 'entering the terminal route node is not completion');
  }
  assert.equal(trace.diagnostics.completionCommitted, true);
  assert.equal(completionEvents, 1);
  assert.ok(distance(trace.position, maze.exit.outside) < 1e-8);
  return trace;
}

function independentlyMeasureLargestBranchDepth(maze) {
  const route = new Set(maze.solutionNodePath), seen = new Set(route), byEdge = new Map(maze.edges.map(edge => [`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`, edge.length]));
  const branches = [];
  for (let id = 0; id < maze.graph.length; id++) {
    if (seen.has(id)) continue;
    const members = [], queue = [id]; seen.add(id);
    for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    for (const node of queue) members.push(node);
    const memberSet = new Set(members);
    let length = 0;
    for (const edge of maze.edges) if (memberSet.has(edge.a) || memberSet.has(edge.b)) length += edge.length;
    const depths = new Map();
    for (const node of members) for (const neighbor of maze.graph[node]) if (route.has(neighbor)) {
      const edgeLength = byEdge.get(`${Math.min(node, neighbor)}:${Math.max(node, neighbor)}`);
      depths.set(node, Math.min(depths.get(node) ?? Infinity, edgeLength));
    }
    const settled = new Set();
    while (true) {
      let current = -1, best = Infinity;
      for (const [node, value] of depths) if (!settled.has(node) && value < best) { current = node; best = value; }
      if (current < 0) break;
      settled.add(current);
      for (const next of maze.graph[current]) if (memberSet.has(next) && !settled.has(next)) {
        const candidate = best + byEdge.get(`${Math.min(current, next)}:${Math.max(current, next)}`);
        if (candidate < (depths.get(next) ?? Infinity)) depths.set(next, candidate);
      }
    }
    branches.push({ length, depth: Math.max(...depths.values()) });
  }
  return branches.sort((a, b) => b.length - a.length)[0]?.depth ?? 0;
}

function minimumGraphCycleLength(maze) {
  let shortest = Infinity;
  for (const edge of maze.edges) {
    const queue = [[edge.a, 0]], seen = new Set([edge.a]);
    for (let index = 0; index < queue.length; index++) {
      const [node, depth] = queue[index];
      if (node === edge.b) { shortest = Math.min(shortest, depth + 1); break; }
      for (const next of maze.graph[node]) if (!seen.has(next)
        && !((node === edge.a && next === edge.b) || (node === edge.b && next === edge.a))) {
        seen.add(next); queue.push([next, depth + 1]);
      }
    }
  }
  return shortest;
}

test('Heart registry uses a validated shape-conforming backend and retains the grid Heart fallback', () => {
  const heart = getShape('heart');
  assert.ok(heart);
  assert.equal(getPlayableShapes().filter(shape => shape.id === 'heart').length, 1);
  const organic = heart.generator(Math.random, 42, 'chosen');
  const fallback = heart.fallbackGenerator(Math.random, 42, 'chosen');
  assert.equal(organic.mazeFormat, 'organic');
  assert.equal(organic.shapeId, 'heart');
  assert.equal(organic.geometry.model, HEART_MAZE_CONSTANTS.model);
  assert.equal(heart.gameplayAdapter(organic), true);
  assert.equal(fallback.mazeFormat, 'shaped');
  assert.equal(fallback.shapeId, 'heart');
  assert.notEqual(organic.layoutFingerprint, fallback.layoutFingerprint);
});

test('analytic Heart outline preserves two lobes, central notch, and a clear lower tip', () => {
  const notch = heartBoundaryPoint(0), rightLobe = heartBoundaryPoint(0.9), tip = heartBoundaryPoint(Math.PI);
  assert.ok(notch.y < 0 && Math.abs(notch.x) < 1e-10);
  assert.ok(rightLobe.y < notch.y);
  assert.ok(tip.y > rightLobe.y);
  assert.ok(heartBoundaryPoint(Math.PI * 2 - 0.9).x < 0, 'the other lobe mirrors the right contour');
  const svg = heartPointToSvg(tip);
  assert.ok(svg.x > 0 && svg.x < 400 && svg.y > 0 && svg.y < 400);
});

test('Heart generation is deterministic, varies across seeds, and keeps its connected fixed-width corridor graph', () => {
  const first = createHeartMaze({ seed: 17 }), repeat = createHeartMaze({ seed: 17 }), other = createHeartMaze({ seed: 18 });
  assert.equal(first.layoutFingerprint, repeat.layoutFingerprint);
  assert.deepEqual(first.graph, repeat.graph);
  assert.notEqual(first.layoutFingerprint, other.layoutFingerprint);
  assert.ok(first.nodes.length >= 10 && first.nodes.length <= 16);
  assert.equal(first.edges.length, first.nodes.length - 1 + HEART_MAZE_CONSTANTS.targetCycleRank);
  assert.equal(first.quality.cycleRank, HEART_MAZE_CONSTANTS.targetCycleRank);
  assert.ok(minimumGraphCycleLength(first) >= 4, 'short triangular cycles that leave tiny wall pockets are avoided');
  assert.equal(first.quality.minimumCycleLength, minimumGraphCycleLength(first));
  assert.equal(first.quality.corridorWidthCrossSectionCount, first.edges.length);
  assert.equal(first.geometry.corridorWidth, HEART_MAZE_CONSTANTS.corridorWidth);
  assert.equal(first.quality.exitInternalDegree, 1);
  assert.equal(first.quality.exitGatedCells, 0);
  assert.ok(first.quality.minimumUsableCenterWidth > 0.06);
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of first.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  assert.equal(reached.size, first.nodes.length);
  for (let id = 0; id < first.graph.length; id++) for (const next of first.graph[id]) assert.ok(first.graph[next].includes(id));
  assert.ok(first.quality.meaningfulDecisions >= HEART_MAZE_CONSTANTS.minimumDecisions);
  assert.ok(first.quality.upperLobeUse.some(Boolean));
  assert.equal(first.geometry.siteSpacing, HEART_MAZE_CONSTANTS.siteSpacing);
  assert.ok(first.quality.minimumOrdinaryCorridorWidth >= HEART_MAZE_CONSTANTS.corridorWidth - HEART_MAZE_CONSTANTS.corridorWidthTolerance);
  assert.ok(first.quality.maximumOrdinaryCorridorWidth <= HEART_MAZE_CONSTANTS.corridorWidth + HEART_MAZE_CONSTANTS.corridorWidthTolerance);
  assert.ok(first.quality.minimumMeasuredUsableCenterWidth > 0.06);
  assert.equal(validateHeartMaze(first), true);
  assert.equal(first.quality.largestOptionalDepth, independentlyMeasureLargestBranchDepth(first));
});

test('rendered Heart passages retain uniform width and Circle-comparable usable clearance', () => {
  for (const seed of [0, 2, 4, 8, 11]) {
    const maze = createHeartMaze({ seed }), fractions = [0.2, 0.4, 0.6, 0.8];
    const widths = measureRenderedCorridorWidths(maze, fractions);
    assert.equal(widths.length, maze.edges.length * fractions.length, 'junction cross-sections are retained even when one side opens into a branch');
    for (const section of widths) {
      if (section.missingBoundary) {
        assert.equal(section.junction, true, `seed ${seed}, edge ${section.edgeId}: an unbounded cross-section is allowed only in the junction transition`);
        continue;
      }
      if (!section.junction) assert.ok(Math.abs(section.width - HEART_MAZE_CONSTANTS.corridorWidth) <= HEART_MAZE_CONSTANTS.corridorWidthTolerance,
        `seed ${seed}, edge ${section.edgeId} at ${(section.fraction * 100).toFixed(0)}%: rendered width ${section.width.toFixed(4)}`);
      assert.ok(section.visibleWidth > 0.13, `seed ${seed}, edge ${section.edgeId}: rendered opening is wide enough`);
      assert.ok(section.usableCenterWidth >= 0.06, `seed ${seed}, edge ${section.edgeId}: pencil retains clearance`);
    }
  }
});

test('all selected Heart passages are physically traceable in both directions and retain ink on backtracking', () => {
  const maze = createHeartMaze({ seed: 29 });
  for (const edge of maze.edges) {
    for (const [from, points] of [[edge.a, getHeartPassagePolyline(maze, edge.id, edge.a)], [edge.b, getHeartPassagePolyline(maze, edge.id, edge.b)]]) {
      const start = maze.nodes[from], trace = createTraceSession({ ...maze, start: { x: start.x, y: start.y } }), pointer = edge.id + 50;
      trace.beginSteering(pointer);
      for (const target of points.slice(1)) {
        const result = trace.steer(pointer, { x: target.x - trace.position.x, y: target.y - trace.position.y });
        assert.equal(result.blocked, false, `edge ${edge.id} ${from}→${edge.a === from ? edge.b : edge.a}: ${result.reason}`);
        assert.equal(result.complete, false);
      }
      const inkAtEnd = trace.stroke.length;
      for (const target of [...points].reverse().slice(1)) {
        const result = trace.steer(pointer, { x: target.x - trace.position.x, y: target.y - trace.position.y });
        assert.equal(result.blocked, false);
      }
      assert.ok(trace.stroke.length > inkAtEnd, 'backtracking appends ink instead of erasing it');
    }
  }
});

test('Heart solution completes only at its declared outward boundary crossing and stops movement once', () => {
  for (const seed of [0, 5, 22, 44]) {
    const maze = createHeartMaze({ seed }), trace = replay(maze, seed + 100);
    assert.equal(trace.diagnostics.exitSide, 'heart-boundary');
    assert.equal(trace.diagnostics.completionReason, 'designated-organic-exit-crossing');
    const endpoint = { ...trace.position }, inkCount = trace.stroke.length;
    const result = trace.steer(seed + 100, { x: maze.exit.direction.x * 0.1, y: maze.exit.direction.y * 0.1 });
    assert.equal(result.moved, false);
    assert.deepEqual(trace.position, endpoint);
    assert.equal(trace.stroke.length, inkCount);
    assert.ok(distance(trace.stroke.at(-1), maze.exit.outside) < 1e-8, 'final ink reaches the declared finish point');
  }
});

test('Heart walls and its indexed collision query agree with an exhaustive independent point reference', () => {
  for (const seed of [3, 31, 87]) {
    const maze = createHeartMaze({ seed });
    let state = (seed + 17) >>> 0;
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
      const samples = [maze.start, ...maze.nodes, ...maze.geometry.collisionSegments.filter((_, index) => index % 11 === 0).map(segment => ({
      x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2,
    }))];
    for (let index = 0; index < 180; index++) samples.push({ x: -1.03 + random() * 2.06, y: -0.77 + random() * 1.54 });
    let agreements = 0, falsePositive = 0, falseNegative = 0;
    for (const point of samples) {
      const production = maze.geometry.isLegalPoint(point), reference = referenceHeartIsLegalPoint(maze, point);
      if (production === reference) agreements++;
      else if (!production && reference) falsePositive++;
      else falseNegative++;
      assert.equal(production, reference, `seed ${seed} point ${point.x.toFixed(4)},${point.y.toFixed(4)}`);
    }
    assert.equal(falsePositive, 0); assert.equal(falseNegative, 0); assert.equal(agreements, samples.length);
  }
});

test('Heart tracer and independent sweep agree on off-center travel through every corridor', () => {
  for (const seed of [14, 64]) {
    const maze = createHeartMaze({ seed }); let comparisons = 0;
    for (const edge of maze.edges) {
      const index = Math.floor(edge.points.length / 2), center = edge.points[index];
      const tangent = { x: edge.points[index + 1].x - edge.points[index - 1].x,
        y: edge.points[index + 1].y - edge.points[index - 1].y };
      const length = Math.hypot(tangent.x, tangent.y), normal = { x: -tangent.y / length, y: tangent.x / length };
      for (const side of [-1, 0, 1]) {
        const start = { x: center.x + normal.x * side * 0.018, y: center.y + normal.y * side * 0.018 };
        const delta = { x: tangent.x / length * 0.008, y: tangent.y / length * 0.008 };
        assert.equal(maze.geometry.isLegalPoint(start), true, `seed ${seed} edge ${edge.id} lateral offset ${side}`);
        assert.equal(referenceHeartIsLegalPoint(maze, start), true);
        const target = { x: start.x + delta.x, y: start.y + delta.y };
        const referenceAllows = referenceHeartSweepIsLegal(maze, start, target);
        const trace = createTraceSession({ ...maze, start }), pointer = seed * 100 + comparisons;
        trace.beginSteering(pointer);
        const result = trace.steer(pointer, delta);
        assert.equal(!result.blocked && distance(trace.position, target) < 1e-5, referenceAllows,
          `seed ${seed} edge ${edge.id} side ${side}`);
        comparisons++;
      }
    }
    assert.equal(comparisons, maze.edges.length * 3, 'center and both legal lateral offsets are checked on every passage');
  }
});

test('Heart ordinary corridors keep uniform width and exclude the solid field around them', () => {
  const maze = createHeartMaze({ seed: 122 });
  const edge = maze.edges[0], index = Math.floor(edge.points.length / 2), center = edge.points[index];
  const tangent = { x: edge.points[index + 1].x - edge.points[index - 1].x, y: edge.points[index + 1].y - edge.points[index - 1].y };
  const length = Math.hypot(tangent.x, tangent.y), normal = { x: -tangent.y / length, y: tangent.x / length };
  assert.equal(maze.geometry.isLegalPoint(center), true);
  assert.ok(maze.geometry.isLegalPoint({ x: center.x + normal.x * 0.02, y: center.y + normal.y * 0.02 }), 'the full marker fits near both wall sides');
  assert.equal(maze.geometry.isLegalPoint({ x: center.x + normal.x * 0.04, y: center.y + normal.y * 0.04 }), false, 'collision stops the pencil before its envelope crosses the rendered wall');
  assert.equal(maze.geometry.corridorWidth, 0.15);
  assert.ok(maze.geometry.minimumUsableCenterWidth > 0.06);
  let solidField = null;
  for (let y = -0.55; y < 0.78 && !solidField; y += 0.035) for (let x = -0.86; x < 0.86; x += 0.035) {
    const point = { x, y };
    if (pointInHeartPolygonForReference(point, maze.geometry.boundaryPolygon)
      && maze.geometry.distanceToPassage(point) > maze.geometry.halfWidth + maze.geometry.contourApproximationError) { solidField = point; break; }
  }
  assert.ok(solidField, 'find a reproducible point in the non-playable solid field');
  assert.equal(maze.geometry.isLegalPoint(solidField), false, 'space outside the corridor union is not playable');
  const wall = distanceToRenderedWall(center, maze);
  assert.ok(Number.isFinite(wall.distance));
  const outside = { x: 2, y: 0 };
  assert.equal(maze.geometry.isLegalPoint(outside), false);
});

test('Heart collision contours use the exact two-decimal coordinates emitted to the rendered SVG', () => {
  const maze = createHeartMaze({ seed: 109 });
  const renderedSegments = [...maze.geometry.svgWallPaths[0].matchAll(/M(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)L(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)];
  const collisionSegments = maze.geometry.collisionSegments.filter(segment => segment.wallType === 'internal-corridor-boundary');
  assert.equal(renderedSegments.length, collisionSegments.length);
  const scale = 400 / (2 * HEART_MAZE_CONSTANTS.viewRadius);
  for (let index = 0; index < renderedSegments.length; index++) {
    const rendered = renderedSegments[index], collision = collisionSegments[index];
    const expected = [
      (collision.a.x + HEART_MAZE_CONSTANTS.viewRadius) * scale,
      (collision.a.y + HEART_MAZE_CONSTANTS.viewRadius) * scale,
      (collision.b.x + HEART_MAZE_CONSTANTS.viewRadius) * scale,
      (collision.b.y + HEART_MAZE_CONSTANTS.viewRadius) * scale,
    ];
    const actual = rendered.slice(1).map(Number);
    for (let coordinate = 0; coordinate < 4; coordinate++) {
      assert.ok(Math.abs(actual[coordinate] - expected[coordinate]) < 1e-8,
        `rendered contour ${index}, coordinate ${coordinate} must match collision endpoint serialization`);
    }
  }
});

test('Heart trace rejects closed geometry, allows legal reversal and requires the actual exit lane', () => {
  const maze = createHeartMaze({ seed: 210 }), trace = createTraceSession(maze);
  trace.beginSteering(1);
  const point = maze.start, far = { x: point.x + 0.6, y: point.y - 0.4 };
  const blocked = trace.steer(1, { x: far.x - point.x, y: far.y - point.y });
  assert.equal(blocked.blocked, true);
  assert.notEqual(trace.diagnostics.completionCommitted, true);
  const outwardAtWrongRim = { x: heartBoundaryPoint(5.5).x, y: heartBoundaryPoint(5.5).y - 0.15 };
  assert.equal(maze.geometry.isLegalPoint(outwardAtWrongRim), false);
});

test('worker serialization and hydration retain Heart topology, boundaries, and tracer completion', () => {
  const original = createHeartMaze({ seed: 811 }), hydrated = hydrateHeartMaze(serializeHeartMaze(original));
  assert.equal(hydrated.layoutFingerprint, original.layoutFingerprint);
  assert.deepEqual(hydrated.graph, original.graph);
  assert.deepEqual(hydrated.geometry.svgWallPaths, original.geometry.svgWallPaths);
  assert.deepEqual(hydrated.geometry.svgBoundaryPaths, original.geometry.svgBoundaryPaths);
  assert.equal(hydrated.geometry.isLegalPoint(hydrated.start), true);
  replay(hydrated, 991);
});

test('worker client dispatches the Heart model to its geometry hydrator', async () => {
  const maze = createHeartMaze({ seed: 731 });
  class HeartWorker {
    static last = null;
    constructor() { this.handlers = {}; HeartWorker.last = this; }
    addEventListener(type, handler) { this.handlers[type] = handler; }
    postMessage(message) { this.request = message; }
    terminate() {}
    respond(data) { this.handlers.message({ data }); }
  }
  const request = requestOrganicMazeGeneration('heart', 731, 'chosen', { WorkerClass: HeartWorker });
  const worker = HeartWorker.last;
  assert.ok(worker);
  worker.respond({ requestId: worker.request.requestId, maze: serializeHeartMaze(maze) });
  const hydrated = await request.promise;
  assert.equal(hydrated.shapeId, 'heart');
  assert.equal(hydrated.geometry.model, HEART_MAZE_CONSTANTS.model);
  assert.equal(hydrated.geometry.isLegalPoint(hydrated.start), true);
});

test('worker client rejects unreadable responses and terminates exactly once', async () => {
  class HeartWorker {
    static last;
    handlers = new Map();
    terminations = 0;
    constructor() { HeartWorker.last = this; }
    addEventListener(type, handler) { this.handlers.set(type, handler); }
    postMessage() {}
    terminate() { this.terminations++; }
    emit(type, event = {}) { this.handlers.get(type)?.(event); }
  }
  const start = () => requestOrganicMazeGeneration('heart', 731, 'chosen', { WorkerClass: HeartWorker });
  const request = start(), worker = HeartWorker.last;
  assert.ok(worker.handlers.has('messageerror'), 'unreadable worker responses need a handler');
  const failure = assert.rejects(request.promise, /unreadable result/);
  worker.emit('messageerror');
  await failure;
  assert.equal(request.cancel(), false);
  worker.emit('error', { message: 'late' });
  worker.emit('messageerror');
  assert.equal(worker.terminations, 1);

  const cancelled = start(), second = HeartWorker.last;
  const abort = assert.rejects(cancelled.promise, { name: 'AbortError' });
  assert.equal(cancelled.cancel(), true);
  await abort;
  second.emit('messageerror');
  assert.equal(second.terminations, 1);
});

test('Heart speed is provisional and Circle polar generation remains the accepted backend', () => {
  assert.equal(HEART_MAZE_CONSTANTS.speed, 0.42);
  const circleA = createPolarCircleMaze({ seed: 707 }), circleB = createPolarCircleMaze({ seed: 707 });
  assert.equal(circleA.layoutFingerprint, circleB.layoutFingerprint);
  assert.equal(circleA.geometry.model, 'polar-annular-sectors-v1');
  assert.deepEqual(circleA.geometry.sectorCounts, [6, 6, 12, 12, 24, 24]);
});
