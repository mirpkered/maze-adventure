import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganicCircleMaze, getOrganicSolutionPolyline, hydrateOrganicCircleMaze, organicPointToSvg, organicWallGeometry, serializeOrganicCircleMaze, validateOrganicMaze, ORGANIC_CIRCLE_CONSTANTS } from '../src/organic-maze.js';
import { createTraceSession } from '../src/tracing.js';
import { SHAPE_REGISTRY, chooseSurpriseShape, getPlayableShapes, getShape } from '../src/shapes.js';
import { validatePolarCircleMaze } from '../src/polar-maze.js';

function replayTo(session, points, lastIndex) {
  for (let index = 1; index <= lastIndex; index++) {
    const point = points[index];
    const result = session.steer(7, { x: point.x - session.position.x, y: point.y - session.position.y });
    if (result.complete || result.blocked) return { index, result };
  }
  return { index: lastIndex, result: null };
}

test('organic circle generation is seeded, connected, valid, and varies between seeds', () => {
  const first = createOrganicCircleMaze({ seed: 122 });
  const repeated = createOrganicCircleMaze({ seed: 122 });
  const another = createOrganicCircleMaze({ seed: 123 });
  assert.equal(first.layoutFingerprint, repeated.layoutFingerprint);
  assert.deepEqual(first.solutionNodePath, repeated.solutionNodePath);
  assert.deepEqual(first.edges.map(edge => edge.points), repeated.edges.map(edge => edge.points));
  assert.notEqual(first.layoutFingerprint, another.layoutFingerprint);
  for (const maze of [first, repeated, another]) {
    assert.equal(validateOrganicMaze(maze), true);
    assert.equal(maze.nodes.length, ORGANIC_CIRCLE_CONSTANTS.interiorNodeCount);
    assert.equal(maze.edges.length, maze.nodes.length + 2, 'one deliberate cycle and two portals');
    assert.equal(maze.graph.reduce((sum, neighbors) => sum + neighbors.length, 0) / 2 - maze.nodes.length + 1, 1);
    assert.ok(maze.graph.every(neighbors => neighbors.length <= 3));
    assert.ok(maze.quality.minimumJunctionAngle >= Math.PI / 2);
    assert.ok(maze.quality.usableCenterWidth >= 0.078);
    assert.equal(maze.quality.exitInternalDegree, 1);
    assert.equal(maze.quality.exitGatedCells, 0);
    assert.ok(maze.quality.solutionLength >= ORGANIC_CIRCLE_CONSTANTS.minimumSolutionLength);
    assert.ok(maze.quality.meaningfulDecisions >= ORGANIC_CIRCLE_CONSTANTS.minimumRouteDecisions);
    assert.ok(maze.quality.branchCount >= 2);
    assert.ok(maze.generationAttempts <= 96);
  }
});

test('organic route replays through the authoritative geometry tracer and finishes only outside the declared portal', () => {
  for (let seed = 0; seed < 16; seed++) {
    const maze = createOrganicCircleMaze({ seed });
    const solution = getOrganicSolutionPolyline(maze);
    const session = createTraceSession(maze);
    assert.equal(session.beginSteering(7), true);
    let completedAt = -1;
    for (let index = 1; index < solution.length; index++) {
      const point = solution[index];
      const result = session.steer(7, { x: point.x - session.position.x, y: point.y - session.position.y });
      assert.equal(result.blocked, false, `seed ${seed}, sample ${index}: ${result.reason}`);
      if (result.complete) { completedAt = index; break; }
      assert.equal(session.diagnostics.completionCommitted, false, `seed ${seed} completed before the outward crossing`);
      assert.equal(maze.geometry.isLegalPoint(session.position), true);
    }
    assert.ok(completedAt > solution.length - 14, `seed ${seed} completion was not at the final portal`);
    assert.equal(session.diagnostics.completionCommitted, true);
    assert.equal(session.diagnostics.completionReason, 'designated-organic-exit-crossing');
    assert.ok(Math.hypot(session.position.x - maze.exit.outside.x, session.position.y - maze.exit.outside.y) < 1e-8);
    const inkAtCompletion = session.stroke.length;
    assert.equal(session.steer(7, { x: 0.3, y: 0.3 }).complete, false);
    assert.equal(session.stroke.length, inkAtCompletion);
  }
});

test('curved wall sweeps stop at the legal boundary and allow redirection without lifting', () => {
  const maze = createOrganicCircleMaze({ seed: 81 });
  const solution = getOrganicSolutionPolyline(maze);
  const middle = Math.floor(solution.length / 2);
  const session = createTraceSession(maze);
  session.beginSteering(7);
  const reached = replayTo(session, solution, middle);
  assert.equal(reached.result, null);
  let blocked = null, probeOrigin = null, probeDelta = null;
  for (let spoke = 0; spoke < 64 && !blocked; spoke++) {
    const angle = spoke * Math.PI * 2 / 64;
    const target = { x: session.position.x + Math.cos(angle) * 0.28, y: session.position.y + Math.sin(angle) * 0.28 };
    if (Math.hypot(target.x, target.y) >= maze.geometry.radius - 0.05 || maze.geometry.isLegalPoint(target)) continue;
    probeOrigin = { ...session.position };
    probeDelta = { x: target.x - session.position.x, y: target.y - session.position.y };
    blocked = session.steer(7, probeDelta);
    if (!blocked.blocked) blocked = null;
  }
  assert.ok(blocked, 'expected a radial probe to encounter a nearby curved wall');
  assert.equal(blocked.wallCollision, true);
  assert.equal(maze.geometry.isLegalPoint(session.position), true);
  const inkAfterStop = session.stroke.length;
  session.steer(7, probeDelta);
  assert.equal(session.stroke.length, inkAfterStop, 'a blocked retry appends no duplicate ink');
  const redirected = session.steer(7, { x: probeOrigin.x - session.position.x, y: probeOrigin.y - session.position.y });
  assert.equal(redirected.blocked, false);
  assert.equal(maze.geometry.isLegalPoint(session.position), true);
  assert.equal(session.active, true);
});

test('large movement cannot tunnel through the outer wall or complete at the entrance', () => {
  const maze = createOrganicCircleMaze({ seed: 43 });
  const session = createTraceSession(maze);
  session.beginSteering(3);
  const outward = maze.entrance.position;
  const length = Math.hypot(outward.x, outward.y);
  const direction = { x: outward.x / length, y: outward.y / length };
  const result = session.steer(3, { x: direction.x * 0.5, y: direction.y * 0.5 });
  assert.equal(result.complete, false);
  assert.equal(result.blocked, true);
  assert.equal(session.diagnostics.completionCommitted, false);
  assert.equal(maze.geometry.isLegalPoint(session.position), true);
  assert.ok(Math.hypot(session.position.x, session.position.y) <= maze.geometry.radius + 1e-8);
});

test('organic backtracking retains append-only ink and gesture cancellation releases steering', () => {
  const maze = createOrganicCircleMaze({ seed: 59 }), solution = getOrganicSolutionPolyline(maze);
  const session = createTraceSession(maze);
  session.beginSteering(4);
  const midpoint = Math.floor(solution.length * 0.42);
  replayTo(session, solution, midpoint);
  const inkLength = session.stroke.length, before = session.position;
  for (let index = midpoint - 1; index > midpoint - 8; index--) {
    const point = solution[index];
    session.steer(4, { x: point.x - session.position.x, y: point.y - session.position.y });
  }
  assert.ok(session.stroke.length >= inkLength);
  assert.notDeepEqual(session.position, before);
  assert.equal(session.cancel(4), true);
  assert.equal(session.active, false);
  assert.equal(session.steer(4, { x: 0.2, y: 0 }).moved, false);
  assert.equal(session.beginSteering(5), true);
  assert.equal(session.active, true);
});

test('organic SVG geometry has curved walls and a consistent world-to-viewBox map', () => {
  const maze = createOrganicCircleMaze({ seed: 211 }), render = organicWallGeometry(maze);
  assert.equal(render.boundaries.length, 2);
  assert.equal(render.walls.length, 1, 'the displayed wall is one contour of the authoritative passage region, not independent offset strokes');
  assert.ok(render.walls[0].length > 1000 && /L/.test(render.walls[0]));
  assert.doesNotMatch(render.walls[0], /NaN|Infinity|undefined/);
  assert.ok(maze.geometry.wallPaths[0].length > 500, 'curved corridor boundaries are tessellated from the same passage-distance field used for collision');
  assert.deepEqual(organicPointToSvg({ x: 0, y: 0 }), { x: 200, y: 200 });
  assert.ok(render.entrance.x >= 0 && render.entrance.x <= 400);
  assert.ok(render.exit.y >= 0 && render.exit.y <= 400);
});

test('rendered wall contours match the passage collision boundary and leave pencil clearance', () => {
  const maze = createOrganicCircleMaze({ seed: 184 }), contours = maze.geometry.wallPaths[0];
  let worstBoundaryError = 0;
  for (let index = 0; index < contours.length; index += 7) {
    const [a, b] = contours[index];
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    worstBoundaryError = Math.max(worstBoundaryError, Math.abs(maze.geometry.distanceToPassage(midpoint) - maze.geometry.halfWidth));
    assert.ok(Math.hypot(midpoint.x, midpoint.y) <= maze.geometry.radius + 1e-5, 'corridor contour does not draw beyond the circular rim');
  }
  assert.ok(worstBoundaryError < 0.004, `distance-field contour agrees with displayed wall within raster tolerance (${worstBoundaryError})`);
  assert.ok(maze.geometry.legalRadius > 0);
  assert.ok(maze.geometry.halfWidth - maze.geometry.legalRadius >= ORGANIC_CIRCLE_CONSTANTS.pencilRadius + ORGANIC_CIRCLE_CONSTANTS.inkRadius - 1e-9);
  const solution = getOrganicSolutionPolyline(maze);
  for (const point of solution.slice(0, -1)) assert.equal(maze.geometry.isLegalPoint(point, 0.001), true);
});

test('public Circle uses polar geometry while both earlier Circle generators remain recoverable', () => {
  const circle = getShape('circle');
  const publicMaze = circle.generator(() => 0.5, 431, 'chosen');
  const fallback = circle.fallbackGenerator(() => 0.5, 431, 'chosen');
  assert.equal(publicMaze.mazeFormat, 'organic');
  assert.equal(publicMaze.shapeId, 'circle');
  assert.equal(publicMaze.shapeName, 'Circle');
  assert.equal(circle.gameplayAdapter(publicMaze), true);
  assert.equal(publicMaze.geometry.model, 'polar-annular-sectors-v1');
  assert.equal(validatePolarCircleMaze(publicMaze), true);
  assert.equal(fallback.mazeFormat, 'shaped');
  assert.equal(fallback.shapeId, 'circle');
  assert.equal(circle.gameplayAdapter(fallback), true);
  const phase4d = createOrganicCircleMaze({ seed: 431, selectionMode: 'qa-prototype' });
  assert.equal(validateOrganicMaze(phase4d), true, 'the prior organic implementation remains available for comparison');
  assert.equal(getPlayableShapes().some(shape => shape.id === 'organic-circle'), false, 'the QA-only identity is not a second public choice');
  assert.equal(chooseSurpriseShape(SHAPE_REGISTRY, () => 0).id, 'castle');
  assert.equal(SHAPE_REGISTRY.length, 9);
});

test('background-generation payload hydrates the same collision geometry and tracer behavior', () => {
  const original = createOrganicCircleMaze({ seed: 266, selectionMode: 'chosen' });
  const payload = structuredClone(serializeOrganicCircleMaze(original));
  assert.equal('spatial' in payload.geometry, false);
  const hydrated = hydrateOrganicCircleMaze(payload);
  assert.equal(hydrated.layoutFingerprint, original.layoutFingerprint);
  assert.equal(hydrated.geometry.wallSegmentCount, original.geometry.wallSegmentCount);
  for (let index = 0; index < original.solutionNodePath.length; index++) {
    const node = original.nodes[original.solutionNodePath[index]];
    assert.equal(hydrated.geometry.isLegalPoint(node), original.geometry.isLegalPoint(node));
  }
  const trace = createTraceSession(hydrated), solution = getOrganicSolutionPolyline(hydrated);
  trace.beginSteering(19);
  let completed = false;
  for (const point of solution.slice(1)) {
    const result = trace.steer(19, { x: point.x - trace.position.x, y: point.y - trace.position.y });
    assert.equal(result.blocked, false);
    if (result.complete) { completed = true; break; }
  }
  assert.equal(completed, true);
});

test('maze-first Circle counts substantial alternatives rather than short decorative stubs', () => {
  const batch = Array.from({ length: 24 }, (_, seed) => createOrganicCircleMaze({ seed }));
  const meanDecisions = batch.reduce((total, maze) => total + maze.quality.meaningfulDecisions, 0) / batch.length;
  assert.ok(meanDecisions >= 4, `every accepted route has substantial choices (${meanDecisions.toFixed(2)} mean)`);
  assert.ok(batch.every(maze => maze.quality.meaningfulDecisions <= maze.quality.routeJunctions));
  assert.ok(Math.min(...batch.map(maze => maze.quality.meaningfulDecisions)) >= ORGANIC_CIRCLE_CONSTANTS.minimumRouteDecisions);
  assert.ok(batch.every(maze => maze.nodes.length === ORGANIC_CIRCLE_CONSTANTS.interiorNodeCount && maze.quality.exitInternalDegree === 1 && maze.quality.exitGatedCells === 0));
});
