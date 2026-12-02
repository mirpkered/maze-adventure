import { writeFile } from 'node:fs/promises';
import { measureOrganicRegions } from '../src/organic-quality.js';
import { ORGANIC_CIRCLE_CONSTANTS } from '../src/organic-maze.js';
import { getOrganicSolutionPolyline, validateOrganicMaze } from '../src/organic-maze.js';
import { createTraceSession } from '../src/tracing.js';
import { getShape } from '../src/shapes.js';

const sampleCount = Number(process.env.ORGANIC_SAMPLE_COUNT ?? 500);
const firstSeed = Number(process.env.ORGANIC_FIRST_SEED ?? 0);
const label = process.argv.find(argument => argument.startsWith('--label='))?.slice('--label='.length) ?? 'final';
const productionCircle = getShape('circle');
if (!productionCircle || productionCircle.id !== 'circle') throw new Error('The active public Circle registry entry is missing.');
if (!Number.isSafeInteger(sampleCount) || sampleCount < 1 || !Number.isSafeInteger(firstSeed)) throw new RangeError('Sample count and first seed must be safe integers.');

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)];
function summarize(values) {
  return { min: Math.min(...values), p10: percentile(values, 0.1), median: percentile(values, 0.5), mean: mean(values), p90: percentile(values, 0.9), p95: percentile(values, 0.95), max: Math.max(...values) };
}

function spatialCoverage(maze, resolution = 112) {
  const radius = maze.geometry.radius, step = (radius * 2) / resolution;
  const playable = new Uint8Array(resolution * resolution), passage = new Uint8Array(playable.length);
  let playableCount = 0, passageCount = 0;
  const bands = [{ min: 0, max: 0.32 }, { min: 0.32, max: 0.63 }, { min: 0.63, max: radius }].map(({ min, max }) => ({ min, max, total: 0, passage: 0 }));
  for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    const point = { x: -radius + (x + 0.5) * step, y: -radius + (y + 0.5) * step };
    const radial = Math.hypot(point.x, point.y);
    if (radial > radius) continue;
    const index = y * resolution + x;
    playable[index] = 1; playableCount++;
    const isPassage = maze.geometry.distanceToPassage(point) <= maze.geometry.halfWidth;
    if (isPassage) { passage[index] = 1; passageCount++; }
    const band = bands.find(item => radial >= item.min && radial < item.max);
    if (band) { band.total++; band.passage += Number(isPassage); }
  }
  const visited = new Uint8Array(playable.length), componentSizes = [];
  for (let index = 0; index < playable.length; index++) {
    if (!playable[index] || passage[index] || visited[index]) continue;
    let size = 0; const queue = [index]; visited[index] = 1;
    for (let offset = 0; offset < queue.length; offset++) {
      const here = queue[offset]; size++;
      const x = here % resolution, y = Math.floor(here / resolution);
      for (const next of [x ? here - 1 : -1, x + 1 < resolution ? here + 1 : -1, y ? here - resolution : -1, y + 1 < resolution ? here + resolution : -1]) {
        if (next >= 0 && playable[next] && !passage[next] && !visited[next]) { visited[next] = 1; queue.push(next); }
      }
    }
    componentSizes.push(size);
  }
  return {
    resolution,
    usableInteriorSamples: playableCount,
    passageSamples: passageCount,
    passageCoveragePercent: Number((passageCount / playableCount * 100).toFixed(3)),
    largestUnusedRegionPercent: Number(((Math.max(0, ...componentSizes) / playableCount) * 100).toFixed(3)),
    unusedRegionCount: componentSizes.length,
    radialCoveragePercent: bands.map(({ min: _min, max: _max, ...band }) => Number((band.passage / Math.max(1, band.total) * 100).toFixed(3))),
  };
}

function validateSolutionTrace(maze, solution, seed) {
  const trace = createTraceSession(maze);
  if (!trace.beginSteering(61)) throw new Error(`seed ${seed}: could not begin solution trace`);
  for (let index = 1; index < solution.length; index++) {
    const result = trace.steer(61, { x: solution[index].x - trace.position.x, y: solution[index].y - trace.position.y });
    if (result.blocked) throw new Error(`seed ${seed}: solution blocked at ${index}: ${result.reason}`);
    if (result.complete && index < solution.length - 12) throw new Error(`seed ${seed}: completion occurred before the final exit segment`);
  }
  if (!trace.diagnostics.completionCommitted) throw new Error(`seed ${seed}: legal outward exit did not complete`);
  const completedInk = trace.stroke.length;
  const after = trace.steer(61, { x: 0.5, y: 0.2 });
  if (after.moved || after.complete || trace.stroke.length !== completedInk) throw new Error(`seed ${seed}: post-completion movement was accepted`);
  return { solutionTracePoints: solution.length, completedInkPoints: completedInk };
}

function branchDepthMetrics(maze) {
  const routeNodes = new Set(maze.solutionNodePath), adjacency = maze.graph.map(() => []);
  for (const edge of maze.geometry.edges) {
    if (!Number.isInteger(edge.a) || !Number.isInteger(edge.b)) continue;
    adjacency[edge.a].push({ to: edge.b, length: edge.length });
    adjacency[edge.b].push({ to: edge.a, length: edge.length });
  }
  const visited = new Set(routeNodes), depths = [], deadEndDepths = [];
  for (let origin = 0; origin < maze.graph.length; origin++) {
    if (visited.has(origin)) continue;
    const members = [], queue = [origin]; visited.add(origin);
    for (let index = 0; index < queue.length; index++) {
      const node = queue[index]; members.push(node);
      for (const edge of adjacency[node]) if (!routeNodes.has(edge.to) && !visited.has(edge.to)) { visited.add(edge.to); queue.push(edge.to); }
    }
    const memberSet = new Set(members), distances = new Map();
    for (const node of members) for (const edge of adjacency[node]) {
      if (routeNodes.has(edge.to)) distances.set(node, Math.min(distances.get(node) ?? Infinity, edge.length));
    }
    const pending = new Set(members);
    while (pending.size) {
      let nearest = null, nearestDistance = Infinity;
      for (const node of pending) if ((distances.get(node) ?? Infinity) < nearestDistance) { nearest = node; nearestDistance = distances.get(node); }
      if (nearest === null) break;
      pending.delete(nearest);
      for (const edge of adjacency[nearest]) if (memberSet.has(edge.to)) {
        const candidate = nearestDistance + edge.length;
        if (candidate < (distances.get(edge.to) ?? Infinity)) distances.set(edge.to, candidate);
      }
    }
    const reachableDepths = members.map(node => distances.get(node)).filter(Number.isFinite);
    if (reachableDepths.length) depths.push(Math.max(...reachableDepths));
    const leaves = members.filter(node => maze.graph[node].length === 1).map(node => distances.get(node)).filter(Number.isFinite);
    if (leaves.length) deadEndDepths.push(Math.max(...leaves));
  }
  return { optionalBranchDepths: depths.sort((a, b) => b - a), largestOptionalBranchDepth: Math.max(0, ...depths), largestDeadEndLength: Math.max(0, ...deadEndDepths) };
}

function validateUnauthorizedPerimeter(maze, seed) {
  const trace = createTraceSession(maze);
  if (!trace.beginSteering(63)) throw new Error(`seed ${seed}: could not begin perimeter safety trace`);
  const directionLength = Math.hypot(maze.entrance.position.x - maze.start.x, maze.entrance.position.y - maze.start.y);
  const outward = { x: (maze.entrance.position.x - maze.start.x) / directionLength, y: (maze.entrance.position.y - maze.start.y) / directionLength };
  const target = { x: maze.start.x + outward.x * 0.32, y: maze.start.y + outward.y * 0.32 };
  const result = trace.steer(63, { x: target.x - trace.position.x, y: target.y - trace.position.y });
  if (!result.blocked || result.complete || !maze.geometry.isLegalPoint(trace.position, 1e-6)) throw new Error(`seed ${seed}: unauthorized entrance crossing was not blocked safely`);
  return true;
}

const seeds = [], fingerprints = new Set(), timings = [], attempts = [], decisions = [], lengths = [], coverage = [], largestUnused = [], branches = [], largestBranch = [], junctions = [], deadEnds = [], loops = [], nodeCounts = [], edgeCounts = [], radialBands = [[], [], []];
let wallStops = 0, redirects = 0, completedRoutes = 0, unauthorizedPerimeterStops = 0;
for (let offset = 0; offset < sampleCount; offset++) {
  const seed = firstSeed + offset, began = performance.now(), maze = productionCircle.generator(Math.random, seed, 'chosen'), duration = performance.now() - began;
  if (!productionCircle.gameplayAdapter(maze) || !validateOrganicMaze(maze)) throw new Error(`seed ${seed}: public Circle registry generator or organic validator failed`);
  if (fingerprints.has(maze.layoutFingerprint)) throw new Error(`seed ${seed}: duplicate fingerprint ${maze.layoutFingerprint}`);
  fingerprints.add(maze.layoutFingerprint);
  let regions = measureOrganicRegions(maze, 224);
  if (regions.enclosedRegionCount !== 1 || regions.tinyEnclosedRegions !== 0) regions = measureOrganicRegions(maze, 448);
  if (regions.enclosedRegionCount !== 1 || regions.tinyEnclosedRegions !== 0) throw new Error(`seed ${seed}: unintended wall island or tiny enclosed cavity`);
  let minimumWallClearance = Infinity, lateralSamples = 0, maxContourError = 0;
  const footprint = ORGANIC_CIRCLE_CONSTANTS.pencilRadius + ORGANIC_CIRCLE_CONSTANTS.inkRadius;
  for (const edge of maze.geometry.edges) {
    // Every intended passage is replayed both ways, not just the selected solution.
    const session = createTraceSession({ ...maze, start: edge.points[0] }); session.beginSteering(81);
    for (const point of [...edge.points.slice(1), ...[...edge.points].reverse().slice(1)]) {
      const result = session.steer(81, { x: point.x - session.position.x, y: point.y - session.position.y });
      if (result.blocked || result.complete) throw new Error(`seed ${seed}: intended graph edge ${edge.a}:${edge.b} not traversable`);
      minimumWallClearance = Math.min(minimumWallClearance, maze.geometry.wallClearance(point));
    }
    for (let index = 1; index < edge.points.length - 1; index++) {
      const a = edge.points[index-1], b = edge.points[index+1], p = edge.points[index], length = Math.hypot(b.x-a.x,b.y-a.y);
      for (const sign of [-1,1]) {
        const point = { x: p.x - sign * (b.y-a.y)/length * 0.02, y: p.y + sign * (b.x-a.x)/length * 0.02 };
        if (!maze.geometry.isLegalPoint(point)) throw new Error(`seed ${seed}: pinched off-center corridor ${edge.a}:${edge.b}`);
        lateralSamples++;
      }
    }
  }
  if (minimumWallClearance < footprint + 0.024 - 1e-6) throw new Error(`seed ${seed}: insufficient central footprint clearance ${minimumWallClearance}`);
  for (const [a,b] of maze.geometry.wallPaths[0]) {
    const point = { x:(a.x+b.x)/2,y:(a.y+b.y)/2 };
    maxContourError = Math.max(maxContourError, Math.abs(maze.geometry.distanceToPassage(point)-maze.geometry.halfWidth));
  }
  if (maxContourError > 0.004) throw new Error(`seed ${seed}: contour error ${maxContourError}`);
  const solution = getOrganicSolutionPolyline(maze), spatial = spatialCoverage(maze);
  const branchStats = branchDepthMetrics(maze);
  const internalNodes = maze.graph.length, internalEdges = maze.graph.reduce((total, neighbors) => total + neighbors.length, 0) / 2;
  const cycleRank = internalEdges - internalNodes + 1;
  const route = validateSolutionTrace(maze, solution, seed);
  completedRoutes++;
  validateUnauthorizedPerimeter(maze, seed); unauthorizedPerimeterStops++;

  // Exercise a hard stop and same-gesture recovery on an actual solution segment.
  const collisionTrace = createTraceSession(maze); collisionTrace.beginSteering(62);
  const pivot = Math.max(2, Math.floor(solution.length * 0.48));
  for (let index = 1; index <= pivot; index++) {
    const result = collisionTrace.steer(62, { x: solution[index].x - collisionTrace.position.x, y: solution[index].y - collisionTrace.position.y });
    if (result.blocked) throw new Error(`seed ${seed}: path unexpectedly blocked before collision probe`);
  }
  let collision = null;
  for (let spoke = 0; spoke < 64 && !collision; spoke++) {
    const angle = spoke * Math.PI * 2 / 64, target = { x: collisionTrace.position.x + Math.cos(angle) * 0.28, y: collisionTrace.position.y + Math.sin(angle) * 0.28 };
    if (maze.geometry.isLegalPoint(target)) continue;
    const priorInk = collisionTrace.stroke.length;
    const probeDelta = { x: target.x - collisionTrace.position.x, y: target.y - collisionTrace.position.y };
    const result = collisionTrace.steer(62, probeDelta);
    if (result.blocked) {
      const blockedInk = collisionTrace.stroke.length;
      const repeated = collisionTrace.steer(62, probeDelta);
      const repeatedInk = collisionTrace.stroke.slice(blockedInk);
      if (repeatedInk.some((point, index) => index > 0 && Math.hypot(point.x - repeatedInk[index - 1].x, point.y - repeatedInk[index - 1].y) < 0.004)) {
        throw new Error(`seed ${seed}: repeated blocked vector produced duplicate ink points`);
      }
      if (repeatedInk.some(point => !maze.geometry.isLegalPoint(point, 1e-6))) {
        throw new Error(`seed ${seed}: repeated blocked vector ink crossed a curved wall`);
      }
      let redirect = null;
      for (let redirectSpoke = 0; redirectSpoke < 64 && !redirect; redirectSpoke++) {
        const redirectAngle = redirectSpoke * Math.PI * 2 / 64;
        const target = { x: collisionTrace.position.x + Math.cos(redirectAngle) * 0.08, y: collisionTrace.position.y + Math.sin(redirectAngle) * 0.08 };
        if (!maze.geometry.isLegalPoint(target)) continue;
        const attempt = collisionTrace.steer(62, { x: target.x - collisionTrace.position.x, y: target.y - collisionTrace.position.y });
        if (!attempt.blocked && attempt.moved) redirect = attempt;
      }
      if (!redirect) throw new Error(`seed ${seed}: no nearby legal steering redirection after wall collision`);
      collision = { wallStop: true, inkBeforeProbe: priorInk, blockedInk, repeatedBlocked: Boolean(repeated.blocked), legalPartialInkPoints: repeatedInk.length, redirected: true };
    }
  }
  if (!collision) throw new Error(`seed ${seed}: no collision wall could be exercised from the solution route`);
  wallStops++; redirects++;

  const degree = maze.graph.map(neighbors => neighbors.length);
  const angularSeparation = Math.abs(Math.atan2(Math.sin(maze.exit.angle - maze.entrance.angle), Math.cos(maze.exit.angle - maze.entrance.angle)));
  const row = {
    seed,
    regions, minimumWallClearance, lateralSamples, maxContourError, minimumJunctionAngle: maze.quality.minimumJunctionAngle, usableCenterWidth: maze.quality.usableCenterWidth,
    fingerprint: maze.layoutFingerprint,
    nodeCount: internalNodes,
    edgeCount: internalEdges,
    cycleRank,
    junctionCount: degree.filter(value => value >= 3).length,
    solutionLength: Number(maze.quality.solutionLength.toFixed(5)),
    meaningfulDecisions: maze.quality.meaningfulDecisions,
    routeJunctions: maze.quality.routeJunctions,
    optionalBranchCount: maze.quality.branchCount,
    optionalBranchLengths: maze.quality.optionalBranchLengths.map(value => Number(value.toFixed(5))),
    optionalBranchDepths: branchStats.optionalBranchDepths.map(value => Number(value.toFixed(5))),
    largestOptionalBranchDepth: Number(branchStats.largestOptionalBranchDepth.toFixed(5)),
    largestDeadEndLength: Number(branchStats.largestDeadEndLength.toFixed(5)),
    largestOptionalBranch: Number(maze.quality.largestOptionalBranch.toFixed(5)),
    deadEndCount: degree.filter(value => value === 1).length,
    loopCount: cycleRank,
    interiorCoverage: spatial.passageCoveragePercent,
    largestUnusedRegionPercent: spatial.largestUnusedRegionPercent,
    radialCoveragePercent: spatial.radialCoveragePercent,
    minimumCorridorClearance: maze.quality.minimumCorridorClearance,
    entranceAngle: Number(maze.entrance.angle.toFixed(5)),
    exitAngle: Number(maze.exit.angle.toFixed(5)),
    entranceExitAngularSeparation: Number(angularSeparation.toFixed(5)),
    entranceExitArcSeparation: Number((angularSeparation * maze.geometry.radius).toFixed(5)),
    generationAttempts: maze.generationAttempts,
    generationDurationMs: Number(duration.toFixed(3)),
    rejectedCandidates: maze.generationRejections,
    contourSegmentCount: maze.geometry.wallPaths[0].length,
    solutionTracePointCount: route.solutionTracePoints,
    collisionStopAndRedirect: collision,
    valid: true,
  };
  seeds.push(row); timings.push(duration); attempts.push(maze.generationAttempts); lengths.push(row.solutionLength); decisions.push(row.meaningfulDecisions); coverage.push(row.interiorCoverage); largestUnused.push(row.largestUnusedRegionPercent); branches.push(row.optionalBranchCount); largestBranch.push(row.largestOptionalBranch); junctions.push(row.junctionCount); deadEnds.push(row.deadEndCount); loops.push(row.loopCount); nodeCounts.push(row.nodeCount); edgeCounts.push(row.edgeCount);
  row.radialCoveragePercent.forEach((value, index) => radialBands[index].push(value));
  if ((offset + 1) % 50 === 0) console.log(`Audited ${offset + 1}/${sampleCount} Organic Circle seeds…`);
}

const summary = {
  sampleCount,
  seeds: [firstSeed, firstSeed + sampleCount - 1],
  validSamples: seeds.filter(sample => sample.valid).length,
  uniqueLayouts: fingerprints.size,
  invalidSamples: 0, skippedSamples: 0,
  auditMethod: { allEdgesReplayedBothWays: true, offCenterDisplacement: 0.02, enclosedRasterResolution: [224,448], contourErrorLimit: 0.004, minimumClearanceFromWall: 0.0609 },
  geometryAndTracerPasses: { publicCircleRegistryAdapter: sampleCount, connectedTopology: sampleCount, legalRouteCompletion: completedRoutes, curvedWallStops: wallStops, collisionRedirections: redirects, unauthorizedPerimeterStops, duplicateInkPointsOnRepeatedProbe: 0, curvedWallCrossings: 0, prematureCompletions: 0 },
  nodeCount: summarize(nodeCounts),
  edgeCount: summarize(edgeCounts),
  cycleRank: summarize(loops),
  activeJunctionCount: summarize(junctions),
  solutionLength: summarize(lengths),
  meaningfulDecisions: summarize(decisions),
  optionalBranchCount: summarize(branches),
  largestOptionalBranchLength: summarize(largestBranch),
  largestOptionalBranchDepth: summarize(seeds.map(sample => sample.largestOptionalBranchDepth)),
  largestDeadEndLength: summarize(seeds.map(sample => sample.largestDeadEndLength)),
  deadEndCount: summarize(deadEnds),
  interiorCoveragePercent: summarize(coverage),
  largestUnusedRegionPercent: summarize(largestUnused),
  radialCoveragePercent: radialBands.map(summarize),
  enclosedRegionCount: summarize(seeds.map(sample => sample.regions.enclosedRegionCount)),
  enclosedArea: summarize(seeds.map(sample => sample.regions.enclosedArea)),
  enclosedPerimeter: summarize(seeds.map(sample => sample.regions.enclosedPerimeter)),
  enclosedCompactness: summarize(seeds.flatMap(sample => sample.regions.enclosedCompactness)),
  quadrantCoverage: [0,1,2,3].map(index => summarize(seeds.map(sample => sample.regions.quadrantCoverage[index]))),
  minimumWallClearance: Math.min(...seeds.map(sample => sample.minimumWallClearance)),
  minimumJunctionAngle: Math.min(...seeds.map(sample => sample.minimumJunctionAngle)),
  offCenterSamples: seeds.reduce((total, sample) => total + sample.lateralSamples, 0),
  maximumContourError: Math.max(...seeds.map(sample => sample.maxContourError)),
  generationDurationMs: summarize(timings),
  generationAttempts: summarize(attempts),
  retrySamples: attempts.filter(value => value > 1).length,
  maxAttempts: Math.max(...attempts),
  contourSegmentCount: summarize(seeds.map(sample => sample.contourSegmentCount)),
  recordedSampleCount: seeds.length,
  timingEnvironment: `${process.platform} ${process.arch}; Node ${process.version}`,
  coverageMethod: 'Uniform square raster cell-center samples inside the circular playable radius; samples within corridor half-width of a passage centerline count as traversable. Largest unused region is the largest 4-neighbor connected complement component, normalized by all interior raster samples.',
};
const report = { format: 'maze-adventure-organic-circle-phase4d-audit-v1', label, generatedAt: new Date().toISOString(), method: 'Actual registered Circle generator, all-edge forward/reverse tracer replay, off-center clearance probes, full contour error scan, legal solution and adverse collision replay', summary, samples: seeds };
const jsonPath = new URL(`../docs/ORGANIC_CIRCLE_PHASE4D_${label.toUpperCase()}.json`, import.meta.url);
await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
console.log(`Wrote ${seeds.length} sample records to ${jsonPath.pathname}`);
