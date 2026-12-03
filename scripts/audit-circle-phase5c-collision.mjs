import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createTraceSession } from '../src/tracing.js';
import { getPolarCircleSolutionPolyline, POLAR_CIRCLE_CONSTANTS, validatePolarCircleMaze } from '../src/polar-maze.js';
import { getShape } from '../src/shapes.js';
import { distanceToRenderedWall, movementDistanceToRenderedWall, nearestRenderedWall, nearestRenderedCenterlineWall,
  POLAR_RENDER_REFERENCE, readRenderedCircleWalls, referenceMovementCollision } from './polar-geometry-reference.mjs';

const firstSeed = Number(process.env.POLAR_PHASE5C_FIRST_SEED ?? 0);
const sampleCount = Number(process.env.POLAR_PHASE5C_SAMPLE_COUNT ?? 500);
const outputPath = process.env.POLAR_PHASE5C_OUTPUT ?? '../docs/CIRCLE_PHASE5C_500_SEED_AUDIT.json';
if (!Number.isSafeInteger(firstSeed) || !Number.isSafeInteger(sampleCount) || sampleCount < 1) throw new RangeError('Set valid POLAR_PHASE5C_FIRST_SEED and POLAR_PHASE5C_SAMPLE_COUNT values.');
const historical = JSON.parse(await readFile(new URL('../docs/CIRCLE_PHASE5B_500_SEED_AUDIT.json', import.meta.url), 'utf8'));
const previousBySeed = new Map(historical.seeds.map(record => [record.seed, record.fingerprint]));
const productionCircle = getShape('circle');
if (!productionCircle?.geometryProvider) throw new Error('Public production Circle is unavailable.');

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const summarize = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => sorted[Math.floor((sorted.length - 1) * p)] ?? 0;
  return sorted.length ? { count: sorted.length, min: sorted[0], median: percentile(.5), p95: percentile(.95), max: sorted.at(-1) } : null;
};
const randomFor = seed => {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
};
const segmentDistance = (point, segment) => {
  const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / length2)) : 0;
  return Math.hypot(point.x - segment.a.x - dx * t, point.y - segment.a.y - dy * t);
};
const pointAndTangentOnWall = (wall, fraction) => {
  if (wall.kind === 'line') {
    const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y, length = Math.hypot(dx, dy);
    return { point: { x: wall.a.x + dx * fraction, y: wall.a.y + dy * fraction }, tangent: { x: dx / length, y: dy / length }, normal: { x: -dy / length, y: dx / length } };
  }
  const angle = wall.startAngle + wall.span * fraction, cosine = Math.cos(angle), sine = Math.sin(angle);
  return { point: { x: wall.radius * cosine, y: wall.radius * sine }, tangent: { x: -sine, y: cosine }, normal: { x: cosine, y: sine } };
};

const startLayout = performance.now();
const records = [], failures = [], fingerprints = new Set();
const generatedMs = [], exactRouteMargins = [], indexedDistanceErrors = [], queryComparisons = [];
let largestIndexedRenderedDifference = null;
const authoritativeTraceMs = [], passageReplayCounts = [];
const movementComparisons = { cases: 0, falsePositiveRejects: 0, falseNegativeAccepts: 0, blockedExpected: 0, acceptedExpected: 0 };
const falsePositiveExamples = [];
let historicalFingerprintMismatches = 0, referencePathCount = 0, collisionSegmentCount = 0;

function check(ok, seed, message, detail = '') {
  if (!ok) throw new Error(`seed ${seed}: ${message}${detail ? ` (${detail})` : ''}`);
}

function auditTopology(maze, seed) {
  check(validatePolarCircleMaze(maze), seed, 'production Circle validator accepts the layout');
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  check(reached.size === maze.nodes.length, seed, 'all regions are connected');
  for (let node = 0; node < maze.graph.length; node++) for (const neighbor of maze.graph[node]) {
    check(maze.graph[neighbor].includes(node), seed, `passage ${node}–${neighbor} is reciprocal`);
  }
  check(maze.graph[maze.exit.cell].length === 1, seed, 'exit remains terminal with exactly one internal passage');
  const withoutExit = new Set([0]), noExitQueue = [0];
  for (let index = 0; index < noExitQueue.length; index++) for (const next of maze.graph[noExitQueue[index]]) {
    if (next !== maze.exit.cell && !withoutExit.has(next)) { withoutExit.add(next); noExitQueue.push(next); }
  }
  check(withoutExit.size === maze.nodes.length - 1, seed, 'there are zero regions gated behind the exit');
  return { connectedRegions: reached.size, internalPassages: maze.edges.length, exitDegree: maze.graph[maze.exit.cell].length, exitGatedRegions: 0 };
}

function replaySolution(maze, points, seed) {
  const trace = createTraceSession(maze), pointer = 8100 + seed;
  check(trace.beginSteering(pointer), seed, 'solution trace begins');
  for (let index = 1; index < points.length; index++) {
    const before = trace.position, target = points[index];
    const result = trace.steer(pointer, { x: target.x - before.x, y: target.y - before.y });
    check(!result.blocked, seed, `legal solution movement ${index} is accepted`, result.reason);
    check(index === points.length - 1 ? result.complete : !result.complete, seed,
      index === points.length - 1 ? 'only outward exit crossing completes' : `solution waypoint ${index} does not complete early`);
  }
  check(trace.diagnostics.completionCommitted, seed, 'completion commits exactly once at the designated outward crossing');
  check(distance(trace.position, maze.exit.outside) < 1e-9, seed, 'pencil ends at the defined finish position');
  const inkCount = trace.stroke.length;
  for (let index = 1; index < trace.stroke.length; index++) check(distance(trace.stroke[index - 1], trace.stroke[index]) <= 0.00801, seed,
    'permanent ink stays continuous without a jump', `stroke sample ${index}`);
  const after = trace.steer(pointer, { x: .1, y: .1 });
  check(!after.moved && trace.stroke.length === inkCount, seed, 'movement and ink stop after completion');
  trace.end(pointer);
  return { solutionSegments: points.length - 1, finalInkPoints: inkCount };
}

function auditEveryPassage(maze, seed) {
  let directions = 0;
  for (const edge of maze.edges) for (const [fromId, toId] of [[edge.a, edge.b], [edge.b, edge.a]]) {
    const trace = createTraceSession({ ...maze, start: maze.nodes[fromId] }), pointer = 9000 + directions;
    check(trace.beginSteering(pointer), seed, `passage ${fromId}→${toId} begins`);
    for (const target of [edge.portal, maze.nodes[toId]]) {
      const result = trace.steer(pointer, { x: target.x - trace.position.x, y: target.y - trace.position.y });
      check(!result.blocked && !result.complete, seed, `reciprocal open passage ${fromId}→${toId} accepts`, result.reason);
    }
    trace.end(pointer); directions++;
  }
  return directions;
}

function auditBacktracking(maze, points, seed) {
  const trace = createTraceSession(maze), pointer = 10000 + seed, turnback = Math.max(2, Math.floor((points.length - 2) * .58));
  trace.beginSteering(pointer);
  for (let index = 1; index <= turnback; index++) {
    const result = trace.steer(pointer, { x: points[index].x - trace.position.x, y: points[index].y - trace.position.y });
    check(!result.blocked && !result.complete, seed, `solution path reaches backtracking point ${index}`);
  }
  const retainedAtTurn = trace.stroke.length;
  for (let index = turnback - 1; index >= 0; index--) {
    const result = trace.steer(pointer, { x: points[index].x - trace.position.x, y: points[index].y - trace.position.y });
    check(!result.blocked && !result.complete, seed, `legal backtrack segment ${index}`);
  }
  check(distance(trace.position, maze.start) < 1e-8, seed, 'backtracking returns to start');
  check(trace.stroke.length > retainedAtTurn, seed, 'backtracking preserves and appends permanent ink');
  trace.end(pointer);
  return { backtrackedSegments: turnback, inkAtTurn: retainedAtTurn, inkAfterReturn: trace.stroke.length };
}

function auditClosedWallRecovery(maze, walls, seed) {
  for (const segment of maze.geometry.collisionSegments) {
    const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y, length = Math.hypot(dx, dy);
    if (length < .04 || segment.wallType === 'outer-boundary') continue;
    const center = { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
    const normal = { x: -dy / length, y: dx / length };
    for (const sign of [-1, 1]) {
      const offset = maze.geometry.requiredWallClearance + .025;
      const from = { x: center.x + normal.x * offset * sign, y: center.y + normal.y * offset * sign };
      const through = { x: center.x - normal.x * offset * sign, y: center.y - normal.y * offset * sign };
      if (Math.hypot(from.x, from.y) > .92 || Math.hypot(through.x, through.y) > .92 || !maze.geometry.isLegalPoint(from)) continue;
      const trace = createTraceSession({ ...maze, start: from }), pointer = 11000 + seed;
      trace.beginSteering(pointer);
      const result = trace.steer(pointer, { x: through.x - from.x, y: through.y - from.y });
      if (!result.blocked || !result.collision?.wallId) continue;
      const contact = { ...trace.position }, inkAtContact = trace.stroke.length;
      const repeat = trace.steer(pointer, { x: through.x - from.x, y: through.y - from.y });
      check(repeat.blocked && distance(trace.position, contact) < 1e-9, seed, 'sustained wall pressure does not oscillate');
      check(trace.stroke.length === inkAtContact, seed, 'blocked repeated frames do not duplicate ink');
      const away = trace.steer(pointer, { x: normal.x * sign * .01, y: normal.y * sign * .01 });
      check(away.moved && !away.blocked, seed, 'the same gesture immediately moves away from a wall');
      trace.end(pointer);
      return { blockedWallType: result.collision.wallType, blockedWallId: result.collision.wallId, redirectionWithoutLift: true, stableContact: true };
    }
  }
  throw new Error(`seed ${seed}: no closed internal wall fixture supported impact and recovery`);
}

function auditUnauthorizedEntrance(maze, seed) {
  const entrance = maze.entrance.position, radius = distance({ x: 0, y: 0 }, entrance);
  const outside = { x: entrance.x / radius * (maze.geometry.radius + .09), y: entrance.y / radius * (maze.geometry.radius + .09) };
  const trace = createTraceSession(maze), pointer = 12000 + seed;
  trace.beginSteering(pointer);
  const result = trace.steer(pointer, { x: outside.x - trace.position.x, y: outside.y - trace.position.y });
  check(result.blocked && !result.complete, seed, 'the entrance does not become an unauthorized outward exit');
  check(distance(trace.position, { x: 0, y: 0 }) <= maze.geometry.radius + 1e-6, seed, 'unauthorized perimeter move stays within the circle');
  trace.end(pointer);
  return result.reason;
}

for (let offset = 0; offset < sampleCount; offset++) {
  const seed = firstSeed + offset;
  try {
    const started = performance.now();
    const maze = productionCircle.generator(() => .5, seed, 'chosen');
    const generationMs = performance.now() - started;
    generatedMs.push(generationMs);
    const priorFingerprint = previousBySeed.get(seed);
    const fingerprintMatched = priorFingerprint === maze.layoutFingerprint;
    if (priorFingerprint !== undefined && !fingerprintMatched) historicalFingerprintMismatches++;
    check(priorFingerprint === undefined || fingerprintMatched, seed, 'geometry fingerprint matches Phase 5B', `${priorFingerprint} → ${maze.layoutFingerprint}`);
    check(!fingerprints.has(maze.layoutFingerprint), seed, 'layout is unique in this sample');
    fingerprints.add(maze.layoutFingerprint);
    check(maze.geometry.minimumCorridorWidth > 2 * maze.geometry.requiredWallClearance, seed, 'positive conservative legal center width');
    const topology = auditTopology(maze, seed);

    const walls = readRenderedCircleWalls(maze);
    referencePathCount += walls.length;
    collisionSegmentCount += maze.geometry.collisionSegments.length;
    const solution = getPolarCircleSolutionPolyline(maze);
    let minimumExactMargin = Infinity;
    for (let index = 1; index < solution.length; index++) {
      const movement = referenceMovementCollision(solution[index - 1], solution[index], walls, POLAR_RENDER_REFERENCE.markerRadiusWorld);
      minimumExactMargin = Math.min(minimumExactMargin, movement.margin);
      check(!movement.blocked, seed, 'independent SVG-path reference accepts each solution segment', `segment ${index}, ${movement.nearest.wall.wallKind}, margin ${movement.margin}`);
    }
    exactRouteMargins.push(minimumExactMargin);
    const traceStarted = performance.now();
    const solutionReplay = replaySolution(maze, solution, seed);
    const passageDirections = auditEveryPassage(maze, seed);
    const backtracking = auditBacktracking(maze, solution, seed);
    const closedWallRecovery = auditClosedWallRecovery(maze, walls, seed);
    const unauthorizedEntranceReason = auditUnauthorizedEntrance(maze, seed);
    authoritativeTraceMs.push(performance.now() - traceStarted);
    passageReplayCounts.push(passageDirections);

    // The production index and its raw segment list must agree with a separate
    // exhaustive point-to-segment scan. Samples are deliberately placed on
    // both sides of real wall segments, including near bin boundaries.
    const random = randomFor(seed ^ 0xA51C3);
    let seedIndexErrors = 0, seedIndexErrorMax = 0;
    for (let probe = 0; probe < 12; probe++) {
      const segment = maze.geometry.collisionSegments[Math.floor(random() * maze.geometry.collisionSegments.length)];
      const t = .1 + random() * .8;
      const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y, length = Math.hypot(dx, dy);
      const normal = length ? { x: -dy / length, y: dx / length } : { x: 1, y: 0 };
      const offset = (random() * 2 - 1) * .12;
      const point = { x: segment.a.x + dx * t + normal.x * offset, y: segment.a.y + dy * t + normal.y * offset };
      let exhaustive = Infinity;
      for (const candidate of maze.geometry.collisionSegments) exhaustive = Math.min(exhaustive, segmentDistance(point, candidate));
      const indexedResult = maze.geometry.wallIndex.nearest(point, .14);
      const indexed = indexedResult.distance;
      if (exhaustive <= .14) {
        const error = Math.abs(indexed - exhaustive);
        indexedDistanceErrors.push(error);
        seedIndexErrors++;
        seedIndexErrorMax = Math.max(seedIndexErrorMax, error);
        check(error <= 1e-10, seed, 'spatial index equals exhaustive collision-segment distance', `difference ${error}`);
      }
      const exact = nearestRenderedCenterlineWall(point, walls);
      if (exact.centerlineDistance <= .14) {
        const difference = Math.abs(exact.centerlineDistance - indexed);
        queryComparisons.push(difference);
        if (!largestIndexedRenderedDifference || difference > largestIndexedRenderedDifference.differenceWorld) {
          largestIndexedRenderedDifference = { seed, probe, point, indexedDistanceWorld: indexed,
            indexedWallId: indexedResult.segment?.wallId ?? null, indexedWallType: indexedResult.segment?.wallType ?? null,
            renderedNearestWallType: exact.wall.wallKind,
            renderedDistanceWorld: exact.centerlineDistance, differenceWorld: difference };
        }
      }
    }

    // Exercise movements starting in open space and close to rendered walls.
    // The slow oracle uses actual SVG paths and the marker's rendered outline.
    let movementProbes = 0;
    for (let probe = 0; probe < 16; probe++) {
      let from = null, delta = null;
      for (let attempt = 0; attempt < 80 && !from; attempt++) {
        if (attempt < 48) {
          const wall = walls[Math.floor(random() * walls.length)];
          const onWall = pointAndTangentOnWall(wall, .15 + random() * .7), sign = random() < .5 ? -1 : 1;
          const targetSurfaceGap = POLAR_RENDER_REFERENCE.markerRadiusWorld + wall.halfWidth + .0004 + random() * .004;
          const point = { x: onWall.point.x + onWall.normal.x * targetSurfaceGap * sign,
            y: onWall.point.y + onWall.normal.y * targetSurfaceGap * sign };
          if (Math.hypot(point.x, point.y) > maze.geometry.radius - .035) continue;
          const exact = nearestRenderedWall(point, walls);
          if (exact.surfaceDistance < POLAR_RENDER_REFERENCE.markerRadiusWorld + .0001 || !maze.geometry.isLegalPoint(point)) continue;
          from = point;
          const lengthMove = .002 + random() * .012;
          const direction = random() < .65 ? onWall.tangent : { x: Math.cos(random() * Math.PI * 2), y: Math.sin(random() * Math.PI * 2) };
          delta = { x: direction.x * lengthMove, y: direction.y * lengthMove };
        } else {
          const angle = random() * Math.PI * 2, radius = .15 + Math.sqrt(random()) * .82;
          const point = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
          const exact = nearestRenderedWall(point, walls);
          if (exact.surfaceDistance < POLAR_RENDER_REFERENCE.markerRadiusWorld + .0001 || !maze.geometry.isLegalPoint(point)) continue;
          from = point;
          const direction = random() * Math.PI * 2, lengthMove = .002 + random() * .035;
          delta = { x: Math.cos(direction) * lengthMove, y: Math.sin(direction) * lengthMove };
        }
      }
      if (!from) continue;
      const to = { x: from.x + delta.x, y: from.y + delta.y };
      if (Math.hypot(to.x, to.y) >= maze.geometry.radius - .025) continue;
      const oracle = referenceMovementCollision(from, to, walls, POLAR_RENDER_REFERENCE.markerRadiusWorld);
      const trace = createTraceSession({ ...maze, start: from });
      trace.beginSteering(400 + probe);
      const result = trace.steer(400 + probe, delta);
      movementComparisons.cases++;
      movementProbes++;
      if (oracle.blocked && result.moved && !result.blocked) movementComparisons.falseNegativeAccepts++;
      if (!oracle.blocked && result.blocked) {
        movementComparisons.falsePositiveRejects++;
        if (falsePositiveExamples.length < 24) falsePositiveExamples.push({ seed, probe, from, to,
          accepted: trace.position, reason: result.reason, oracleMarginWorld: oracle.margin,
          limitingWall: oracle.nearest.wall.wallKind, wallId: result.collision?.wallId ?? null,
          wallCenterDistance: result.collision?.wallCenterDistance ?? null,
          productionClearanceWorld: maze.geometry.requiredWallClearance,
          wallSurfaceGapAtStartWorld: nearestRenderedWall(from, walls).surfaceDistance - POLAR_RENDER_REFERENCE.markerRadiusWorld });
      }
      if (oracle.blocked) movementComparisons.blockedExpected++;
      else movementComparisons.acceptedExpected++;
      check(!(oracle.blocked && result.moved && !result.blocked), seed, 'tracer does not accept a swept movement crossing a visible wall', `probe ${probe}`);
      trace.end(400 + probe);
    }
    check(movementProbes >= 8, seed, 'at least eight independent random/off-center movement probes execute');
    records.push({ seed, fingerprint: maze.layoutFingerprint, fingerprintMatchedToPhase5B: priorFingerprint === undefined ? null : fingerprintMatched,
      passed: true, generationDurationMs: Number(generationMs.toFixed(3)), generationAttempts: maze.generationAttempts,
      wallPathCount: walls.length, collisionSegmentCount: maze.geometry.collisionSegments.length,
      topology, solutionReplay, reciprocalPassageDirectionsReplayed: passageDirections, backtracking,
      closedWallRecovery, unauthorizedEntranceReason,
      minimumIndependentSolutionMarginWorld: Number(minimumExactMargin.toFixed(7)),
      indexedPointDistanceProbeCount: seedIndexErrors, indexedDistanceMaxErrorWorld: Number(seedIndexErrorMax.toFixed(10)), movementProbes });
  } catch (error) {
    failures.push({ seed, error: error instanceof Error ? error.message : String(error) });
    records.push({ seed, passed: false, error: error instanceof Error ? error.message : String(error) });
  }
  if ((offset + 1) % 50 === 0) console.log(`Phase 5C collision audit ${offset + 1}/${sampleCount}; failures=${failures.length}`);
}

const passed = records.filter(record => record.passed);
const report = {
  audit: 'Maze Adventure Phase 5C Circle rendered-wall collision comparison', generatedAt: new Date().toISOString(),
  productionPath: 'getShape("circle").generator(() => .5, seed, "chosen") → createTraceSession → independent exact reader of rendered SVG wall paths',
  reference: 'Slow independent oracle parses generated SVG line/arc path data and their visible stroke widths; swept point-footprint clearance uses analytic line/arc distance. Production spatial-index results are compared to exhaustive segment scans.',
  seedRange: { first: firstSeed, last: firstSeed + sampleCount - 1 }, sampleCount,
  previousAudit: 'docs/CIRCLE_PHASE5B_500_SEED_AUDIT.json',
  geometry: { productionRequiredWallClearance: POLAR_CIRCLE_CONSTANTS.requiredWallClearance, markerOuterRadiusWorld: POLAR_RENDER_REFERENCE.markerRadiusWorld,
    inkRadiusWorld: POLAR_RENDER_REFERENCE.inkRadiusWorld, actualWallHalfWidthWorld: POLAR_RENDER_REFERENCE.outerWallStrokeWidthSvg / 2 * (2 * POLAR_RENDER_REFERENCE.viewRadius / POLAR_RENDER_REFERENCE.viewBoxSize),
    previousFingerprintsMatched: records.filter(record => record.fingerprintMatchedToPhase5B === true).length,
    previousFingerprintsCompared: records.filter(record => record.fingerprintMatchedToPhase5B !== null).length,
    historicalFingerprintMismatches, referencePathCount, collisionSegmentCount,
    solutionRouteMarginWorld: summarize(exactRouteMargins), indexedExhaustiveDistanceErrorWorld: summarize(indexedDistanceErrors),
    indexedVsRenderedArcCenterlineDifferenceWorld: summarize(queryComparisons), largestIndexedRenderedDifference },
  movementComparisons: { ...movementComparisons, falsePositiveRejectRatePercent: movementComparisons.cases ? Number((movementComparisons.falsePositiveRejects / movementComparisons.cases * 100).toFixed(3)) : 0,
    falseNegativeAcceptRatePercent: movementComparisons.cases ? Number((movementComparisons.falseNegativeAccepts / movementComparisons.cases * 100).toFixed(3)) : 0 },
  authoritativeTracerReplay: { elapsedMs: summarize(authoritativeTraceMs), reciprocalPassageDirections: passageReplayCounts.reduce((sum, count) => sum + count, 0),
    minimumPassagesPerSeed: Math.min(...passageReplayCounts), maximumPassagesPerSeed: Math.max(...passageReplayCounts),
    solutionReplays: passed.filter(record => record.solutionReplay?.solutionSegments > 0).length,
    backtrackingReplays: passed.filter(record => record.backtracking?.backtrackedSegments > 0).length },
  falsePositiveExamples, generationMs: summarize(generatedMs), results: { passed: passed.length, failed: failures.length, uniqueFingerprints: fingerprints.size }, failures, seeds: records,
  runtimeMs: Number((performance.now() - startLayout).toFixed(1)),
};
await writeFile(new URL(outputPath, import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ results: report.results, geometry: report.geometry, movementComparisons: report.movementComparisons,
  authoritativeTracerReplay: report.authoritativeTracerReplay,
  generationMs: report.generationMs, failures: failures.slice(0, 10), reportPath: outputPath }, null, 2));
if (failures.length) process.exitCode = 1;
