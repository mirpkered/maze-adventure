import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createTraceSession } from '../src/tracing.js';
import { getPolarCircleSolutionPolyline, validatePolarCircleMaze, POLAR_CIRCLE_CONSTANTS } from '../src/polar-maze.js';
import { getShape } from '../src/shapes.js';

const firstSeed = Number(process.env.POLAR_FIRST_SEED ?? 0);
const sampleCount = Number(process.env.POLAR_SAMPLE_COUNT ?? 500);
const productionCircle = getShape('circle');
if (!productionCircle || productionCircle.id !== 'circle' || productionCircle.geometryProvider === undefined) {
  throw new Error('The playable production Circle registry entry is unavailable.');
}
if (!Number.isSafeInteger(firstSeed) || !Number.isSafeInteger(sampleCount) || sampleCount < 1) {
  throw new RangeError('POLAR_FIRST_SEED and POLAR_SAMPLE_COUNT must be safe integers; sample count must be positive.');
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const percentile = (values, fraction) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * fraction)];
};
const summarize = values => values.length ? {
  min: Math.min(...values), mean: mean(values), median: percentile(values, 0.5),
  p95: percentile(values, 0.95), max: Math.max(...values),
} : null;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const failures = [];
const records = [];
const durations = [], traceDurations = [], collisionDurations = [];
const uniqueFingerprints = new Set();

function requireCheck(ok, seed, check, detail = '') {
  if (!ok) throw new Error(`seed ${seed}: ${check}${detail ? ` (${detail})` : ''}`);
}

function replay(maze, points, { includeOutside = true } = {}) {
  const trace = createTraceSession(maze);
  requireCheck(trace.beginSteering(17), maze.seed, 'tracer gesture begins');
  const limit = includeOutside ? points.length : points.length - 1;
  for (let index = 1; index < limit; index++) {
    const target = points[index], before = trace.position;
    const started = performance.now();
    const result = trace.steer(17, { x: target.x - before.x, y: target.y - before.y });
    traceDurations.push(performance.now() - started);
    requireCheck(!result.blocked, maze.seed, `solution movement ${index} is legal`, result.reason);
    if (index < points.length - 1 || !includeOutside) requireCheck(!result.complete, maze.seed, `movement ${index} does not complete early`);
    if (index === points.length - 1 && includeOutside) requireCheck(result.complete, maze.seed, 'designated outward exit crossing completes');
  }
  return trace;
}

function auditBacktracking(maze, points) {
  const trace = createTraceSession(maze);
  requireCheck(trace.beginSteering(23), maze.seed, 'backtracking gesture begins');
  const turnbackAt = Math.max(2, Math.floor((points.length - 2) * 0.58));
  for (let index = 1; index <= turnbackAt; index++) {
    const target = points[index], result = trace.steer(23, { x: target.x - trace.position.x, y: target.y - trace.position.y });
    requireCheck(!result.blocked && !result.complete, maze.seed, `legal outbound segment ${index} before backtracking`);
  }
  const inkBeforeReturn = trace.stroke.length;
  for (let index = turnbackAt - 1; index >= 0; index--) {
    const target = points[index], result = trace.steer(23, { x: target.x - trace.position.x, y: target.y - trace.position.y });
    requireCheck(!result.blocked && !result.complete, maze.seed, `legal backtrack segment ${index}`);
  }
  requireCheck(dist(trace.position, maze.start) < 1e-6, maze.seed, 'backtracking returns to the exact entrance start');
  requireCheck(trace.stroke.length > inkBeforeReturn, maze.seed, 'backtracking keeps outbound ink and adds return ink');
  trace.end(23);
  return { backtrackSegments: turnbackAt, inkRetainedAtTurnback: inkBeforeReturn, returnInkPoints: trace.stroke.length - inkBeforeReturn };
}

function auditPassageEdges(maze) {
  let traversedDirections = 0;
  for (const edge of maze.edges) {
    for (const [fromId, toId] of [[edge.a, edge.b], [edge.b, edge.a]]) {
      const from = maze.nodes[fromId], to = maze.nodes[toId];
      requireCheck(maze.geometry.isLegalPoint(from) && maze.geometry.isLegalPoint(to) && maze.geometry.isLegalPoint(edge.portal), maze.seed,
        `passage ${fromId}-${toId} endpoints remain within measured clearance`);
      const trace = createTraceSession({ ...maze, start: { x: from.x, y: from.y } });
      requireCheck(trace.beginSteering(41), maze.seed, `open edge ${fromId}-${toId} gesture begins`);
      for (const target of [edge.portal, to]) {
        const result = trace.steer(41, { x: target.x - trace.position.x, y: target.y - trace.position.y });
        requireCheck(!result.blocked && !result.complete, maze.seed, `reciprocal open edge ${fromId} → ${toId} traverses with the authoritative tracer`, result.reason);
      }
      trace.end(41);
      traversedDirections++;
    }
  }
  return { reciprocalPassageDirectionsReplayed: traversedDirections };
}

function auditOffCenterPassage(maze) {
  for (const edge of maze.edges) {
    const from = maze.nodes[edge.a], to = maze.nodes[edge.b];
    const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
    if (length < 1e-8) continue;
    const normal = { x: -dy / length, y: dx / length };
    for (const sign of [1, -1]) {
      const shift = { x: normal.x * 0.01 * sign, y: normal.y * 0.01 * sign };
      const fromPoint = { x: from.x + shift.x, y: from.y + shift.y };
      const portal = { x: edge.portal.x + shift.x, y: edge.portal.y + shift.y };
      const toPoint = { x: to.x + shift.x, y: to.y + shift.y };
      if (![fromPoint, portal, toPoint].every(point => maze.geometry.isLegalPoint(point))) continue;
      const trace = createTraceSession({ ...maze, start: fromPoint });
      requireCheck(trace.beginSteering(43), maze.seed, 'off-center passage gesture begins');
      for (const target of [portal, toPoint]) {
        const result = trace.steer(43, { x: target.x - trace.position.x, y: target.y - trace.position.y });
        requireCheck(!result.blocked && !result.complete, maze.seed, `off-center open passage ${edge.a} → ${edge.b} remains traversable`, result.reason);
      }
      trace.end(43);
      return { tested: true, offsetWorldUnits: 0.01, edgeKind: edge.kind };
    }
  }
  throw new Error(`seed ${maze.seed}: no legal off-center open passage probe was available`);
}

function validateReciprocalTopology(maze) {
  const n = maze.nodes.length;
  requireCheck(maze.graph.length === n && n === 1 + maze.geometry.sectorCounts.reduce((sum, count) => sum + count, 0), maze.seed, 'expected one center plus every polar sector');
  const reached = new Set([0]), queue = [0];
  for (let at = 0; at < queue.length; at++) for (const next of maze.graph[queue[at]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  requireCheck(reached.size === n, maze.seed, 'all polar regions connected');
  const graphEdges = new Set();
  for (let node = 0; node < n; node++) {
    requireCheck(new Set(maze.graph[node]).size === maze.graph[node].length, maze.seed, `node ${node} has no duplicate adjacency`);
    for (const next of maze.graph[node]) {
      requireCheck(Number.isInteger(next) && next >= 0 && next < n && maze.graph[next].includes(node), maze.seed, `edge ${node}-${next} is reciprocal`);
      graphEdges.add(`${Math.min(node, next)}:${Math.max(node, next)}`);
    }
  }
  requireCheck(graphEdges.size === maze.edges.length, maze.seed, 'graph and passage edge list agree');
  for (const edge of maze.edges) requireCheck(maze.graph[edge.a].includes(edge.b), maze.seed, `edge ${edge.a}-${edge.b} exists in adjacency`);
  requireCheck(maze.quality.exitInternalDegree === 1 && maze.graph[maze.exit.cell].length === 1, maze.seed, 'exit is terminal with one internal passage');
  const withoutExit = new Set([0]), noExitQueue = [0];
  for (let at = 0; at < noExitQueue.length; at++) for (const next of maze.graph[noExitQueue[at]]) {
    if (next !== maze.exit.cell && !withoutExit.has(next)) { withoutExit.add(next); noExitQueue.push(next); }
  }
  requireCheck(withoutExit.size === n - 1, maze.seed, 'zero regions are gated behind the exit');
  requireCheck(validatePolarCircleMaze(maze), maze.seed, 'production geometry validator passes');
  requireCheck(maze.geometry.minimumCorridorWidth > 2 * maze.geometry.requiredWallClearance, maze.seed, 'usable pencil clearance is positive');
  return { connectedRegions: reached.size, graphEdges: maze.edges.length, exitDegree: maze.graph[maze.exit.cell].length, exitGatedRegions: n - 1 - withoutExit.size };
}

function auditClosedWallAndRedirection(maze) {
  const segments = maze.geometry.collisionSegments;
  for (const segment of segments) {
    const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y, length = Math.hypot(dx, dy);
    if (length < 0.075) continue;
    const mid = { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
    const normal = { x: -dy / length, y: dx / length }, tangent = { x: dx / length, y: dy / length };
    for (const sign of [1, -1]) for (const offset of [0.055, 0.075]) {
      const from = { x: mid.x + normal.x * offset * sign, y: mid.y + normal.y * offset * sign };
      const through = { x: mid.x - normal.x * offset * sign, y: mid.y - normal.y * offset * sign };
      if (Math.hypot(from.x, from.y) > maze.geometry.radius - 0.035 || Math.hypot(through.x, through.y) > maze.geometry.radius - 0.035) continue;
      if (!maze.geometry.isLegalPoint(from) || !maze.geometry.isLegalPoint(through)) continue;
      const contact = { x: mid.x, y: mid.y };
      if (maze.geometry.isLegalPoint(contact)) continue;
      const trace = createTraceSession({ ...maze, start: from }, { collectMetrics: true });
      requireCheck(trace.beginSteering(29), maze.seed, 'adversarial collision gesture begins');
      const started = performance.now();
      const blocked = trace.steer(29, { x: through.x - from.x, y: through.y - from.y });
      collisionDurations.push(performance.now() - started);
      requireCheck(blocked.blocked && !blocked.complete, maze.seed, 'closed-wall sweep is blocked');
      const inkAtBlock = trace.stroke.length;
      let redirected = false;
      for (const direction of [tangent, { x: -tangent.x, y: -tangent.y }]) {
        const target = { x: trace.position.x + direction.x * 0.012, y: trace.position.y + direction.y * 0.012 };
        if (!maze.geometry.isLegalPoint(target)) continue;
        const result = trace.steer(29, { x: target.x - trace.position.x, y: target.y - trace.position.y });
        if (!result.blocked && result.moved) { redirected = true; break; }
      }
      requireCheck(redirected, maze.seed, 'same-gesture redirection resumes after collision');
      requireCheck(trace.stroke.length >= inkAtBlock, maze.seed, 'ink remains append-only during redirection');
      trace.end(29);
      return { closedWallBlocked: true, redirectedWithoutLift: true, collisionQueries: blocked.movementMetrics.geometryQueries };
    }
  }
  throw new Error(`seed ${maze.seed}: no valid interior wall probe could be constructed`);
}

function auditUnauthorizedBoundary(maze) {
  const entrance = maze.entrance.position;
  const length = Math.hypot(entrance.x, entrance.y);
  const outside = { x: entrance.x / length * (maze.geometry.radius + 0.09), y: entrance.y / length * (maze.geometry.radius + 0.09) };
  const trace = createTraceSession(maze);
  trace.beginSteering(31);
  const result = trace.steer(31, { x: outside.x - trace.position.x, y: outside.y - trace.position.y });
  requireCheck(result.blocked && !result.complete, maze.seed, 'unauthorized entrance boundary crossing is blocked', result.reason);
  requireCheck(Math.hypot(trace.position.x, trace.position.y) <= maze.geometry.radius + 1e-6, maze.seed, 'pencil remains inside after unauthorized perimeter attempt');
  trace.end(31);
  return result.reason;
}

for (let offset = 0; offset < sampleCount; offset++) {
  const seed = firstSeed + offset;
  try {
    const started = performance.now();
    const maze = productionCircle.generator(() => 0.5, seed, 'chosen');
    const wallMs = performance.now() - started;
    durations.push(wallMs);
    requireCheck(maze.seed === (seed >>> 0), seed, 'seed metadata is preserved');
    requireCheck(maze.layoutFingerprint && !uniqueFingerprints.has(maze.layoutFingerprint), seed, 'layout fingerprint is unique in this batch', maze.layoutFingerprint);
    uniqueFingerprints.add(maze.layoutFingerprint);
    const topology = validateReciprocalTopology(maze);
    const passageReplay = auditPassageEdges(maze);
    const offCenterPassage = auditOffCenterPassage(maze);
    const points = getPolarCircleSolutionPolyline(maze);
    requireCheck(points.length > 5, seed, 'solution has a multi-region path');
    const trace = replay(maze, points);
    const backtracking = auditBacktracking(maze, points);
    let minimumRouteClearance = Infinity;
    for (const point of trace.stroke) {
      if (Math.hypot(point.x, point.y) > maze.geometry.radius) continue;
      const wallDistance = maze.geometry.wallIndex.query(point, 0.5);
      minimumRouteClearance = Math.min(minimumRouteClearance, wallDistance - maze.geometry.requiredWallClearance);
      requireCheck(wallDistance >= maze.geometry.requiredWallClearance - 1e-8, seed, 'all accepted route/ink points preserve pencil and ink clearance');
    }
    requireCheck(trace.diagnostics.completionCommitted, seed, 'completion commits exactly at the exit crossing');
    requireCheck(Math.hypot(trace.position.x - maze.exit.outside.x, trace.position.y - maze.exit.outside.y) < 1e-8, seed, 'final pencil position matches finish');
    const inkAtFinish = trace.stroke.length;
    const after = trace.steer(17, { x: 0.1, y: 0.1 });
    requireCheck(!after.moved && !after.complete && trace.stroke.length === inkAtFinish, seed, 'post-completion movement and ink are stopped');
    const wall = auditClosedWallAndRedirection(maze);
    const boundaryReason = auditUnauthorizedBoundary(maze);
    const quality = maze.quality;
    records.push({ seed, fingerprint: maze.layoutFingerprint, pass: true, generationDurationMs: Number(wallMs.toFixed(3)), generatorDurationMs: Number(maze.generationDurationMs.toFixed(3)), attempts: maze.generationAttempts,
      nodeCount: maze.nodes.length, edgeCount: maze.edges.length, cycleRank: quality.cycleRank, solutionLength: Number(quality.solutionLength.toFixed(5)), solutionTransitions: quality.solutionTransitions,
      meaningfulDecisions: quality.meaningfulDecisions, routeJunctions: quality.routeJunctions, ringTransitions: quality.ringTransitions,
      outerRingFraction: Number(quality.outerRingFraction.toFixed(5)), optionalBranchCount: quality.branchCount,
      largestOptionalBranchLength: Number(quality.largestOptionalBranch.toFixed(5)), largestOptionalBranchDepth: Number(quality.largestOptionalDepth.toFixed(5)),
      deadEnds: quality.deadEnds, entranceAngle: Number(maze.entrance.angle.toFixed(5)), exitAngle: Number(maze.exit.angle.toFixed(5)), angularSeparation: Number(quality.angularSeparation.toFixed(5)),
      minimumCorridorWidth: Number(quality.minimumCorridorWidth.toFixed(5)), minimumUsableCenterWidth: Number(quality.minimumUsableCenterWidth.toFixed(5)),
      minimumRouteClearanceMargin: Number(minimumRouteClearance.toFixed(6)),
      wallSegmentCount: maze.geometry.collisionSegments.length, solutionTracePoints: points.length, finalInkPoints: trace.stroke.length,
      topology, passageReplay, offCenterPassage, wall, backtracking, unauthorizedBoundaryReason: boundaryReason });
  } catch (error) {
    failures.push({ seed, error: error instanceof Error ? error.message : String(error) });
    records.push({ seed, pass: false, error: error instanceof Error ? error.message : String(error) });
  }
  if ((offset + 1) % 50 === 0) console.log(`Audited ${offset + 1}/${sampleCount} polar Circle seeds; failures=${failures.length}`);
}

const successful = records.filter(record => record.pass);
const by = key => successful.map(record => record[key]);
const generation = summarize(durations), traceTime = summarize(traceDurations), collisionTime = summarize(collisionDurations);
const report = {
  audit: 'Maze Adventure Phase 5B six-band polar Circle production audit',
  generatedAt: new Date().toISOString(),
  productionPath: 'getShape("circle").generator(random, seed, "chosen") → createTraceSession → designated outward exit crossing',
  seedRange: { first: firstSeed, last: firstSeed + sampleCount - 1 }, sampleCount,
  results: { passed: successful.length, failed: failures.length, passRatePercent: Number((successful.length / sampleCount * 100).toFixed(2)), uniqueFingerprints: uniqueFingerprints.size },
  distributions: {
    generationDurationMs: generation, generatorReportedDurationMs: summarize(successful.map(record => record.generatorDurationMs)),
    attempts: summarize(successful.map(record => record.attempts)), solutionLengthWorldUnits: summarize(by('solutionLength')),
    solutionTransitions: summarize(by('solutionTransitions')), meaningfulDecisions: summarize(by('meaningfulDecisions')),
    routeJunctions: summarize(by('routeJunctions')), optionalBranchCount: summarize(by('optionalBranchCount')),
    largestOptionalBranchLength: summarize(by('largestOptionalBranchLength')), largestOptionalBranchDepth: summarize(by('largestOptionalBranchDepth')),
    minimumRouteClearanceMargin: summarize(by('minimumRouteClearanceMargin')),
    deadEnds: summarize(by('deadEnds')), ringTransitions: summarize(by('ringTransitions')), outerRingFraction: summarize(by('outerRingFraction')),
    angularSeparationRadians: summarize(by('angularSeparation')), collisionWallSegmentCount: summarize(by('wallSegmentCount')),
  },
  movementMicrobench: { actualTracerSolutionSegmentMs: traceTime, actualTracerWallSweepMs: collisionTime, measurementNote: 'Node workstation timings for the authoritative tracer; browser SVG rendering and physical iPhone frame pacing are not included.' },
  geometry: { ringRadii: POLAR_CIRCLE_CONSTANTS.ringRadii,
    sectorCounts: POLAR_CIRCLE_CONSTANTS.sectorCounts,
    corridorWidth: POLAR_CIRCLE_CONSTANTS.corridorWidth,
    requiredPencilInkWallFootprint: POLAR_CIRCLE_CONSTANTS.requiredWallClearance,
    minimumUsableCenterWidth: Math.min(...successful.map(record => record.minimumUsableCenterWidth)) },
  failures, seeds: records,
};
await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/CIRCLE_PHASE5B_500_SEED_AUDIT.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ results: report.results, distributions: report.distributions, movementMicrobench: report.movementMicrobench, failures: report.failures.slice(0, 10), reportPath: 'docs/CIRCLE_PHASE5B_500_SEED_AUDIT.json' }, null, 2));
if (failures.length) process.exitCode = 1;
