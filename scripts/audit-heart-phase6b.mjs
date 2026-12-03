import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHeartMaze, getHeartPassagePolyline, getHeartSolutionPolyline, HEART_MAZE_CONSTANTS } from '../src/heart-maze.js';
import { createTraceSession } from '../src/tracing.js';
import { referenceHeartIsLegalPoint, referenceHeartSweepIsLegal, pointInHeartPolygonForReference,
  measureRenderedCorridorWidths } from './heart-collision-reference.mjs';

const SAMPLE_COUNT = Number(process.env.HEART_AUDIT_SAMPLES ?? 500);
const firstSeed = Number(process.env.HEART_AUDIT_FIRST_SEED ?? 0);
if (!Number.isInteger(SAMPLE_COUNT) || SAMPLE_COUNT < 1 || !Number.isInteger(firstSeed)) throw new Error('Audit seed range must use integer values.');
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let randomState = 0x6d2b79f5;
const random = () => { randomState = (Math.imul(randomState ^ (randomState >>> 15), randomState | 1) + 0x6d2b79f5) >>> 0; return randomState / 0x1_0000_0000; };
const rows = [], fingerprints = new Set(), failures = [];
let traceCount = 0, completionCount = 0, falsePositive = 0, falseNegative = 0, pointReferenceSamples = 0, offCenterSamples = 0,
  sweepComparisons = 0, sweepFalsePositive = 0, sweepFalseNegative = 0;
const ordinaryWidthSamples = [], independentOrdinaryWidthSamples = [], junctionWidthSamples = [];
let unboundedJunctionSections = 0, unboundedOrdinarySections = 0;

function replaySolution(maze) {
  const trace = createTraceSession(maze), pointer = maze.seed + 1;
  if (!trace.beginSteering(pointer)) throw new Error('steering did not begin');
  const points = getHeartSolutionPolyline(maze);
  for (let index = 1; index < points.length; index++) {
    const target = points[index], result = trace.steer(pointer, { x: target.x - trace.position.x, y: target.y - trace.position.y });
    if (result.blocked) throw new Error(`solution blocked at ${index}: ${result.reason}`);
    if (index < points.length - 1 && result.complete) throw new Error(`premature completion at solution point ${index}`);
    if (result.complete && index !== points.length - 1) throw new Error('completion committed before the final portal point');
  }
  if (!trace.diagnostics.completionCommitted || distance(trace.position, maze.exit.outside) > 1e-7) throw new Error('outward crossing did not complete at the finish point');
  const stoppedAt = { ...trace.position }, inkLength = trace.stroke.length;
  if (trace.steer(pointer, { x: maze.exit.direction.x * 0.1, y: maze.exit.direction.y * 0.1 }).moved) throw new Error('movement continued after completion');
  if (distance(trace.position, stoppedAt) > 1e-9 || trace.stroke.length !== inkLength) throw new Error('position or ink changed after completion');
  traceCount++; completionCount++;
  return trace;
}

function compareReference(maze, count = 20) {
  const candidates = [maze.start, ...maze.nodes];
  for (let index = 0; index < count; index++) candidates.push({ x: -1.03 + random() * 2.06, y: -0.77 + random() * 1.54 });
  for (const point of candidates) {
    const production = maze.geometry.isLegalPoint(point), reference = referenceHeartIsLegalPoint(maze, point);
    if (production === reference) continue;
    if (!production && reference) falsePositive++; else falseNegative++;
    throw new Error(`independent collision disagreement at (${point.x.toFixed(5)},${point.y.toFixed(5)}) production=${production} reference=${reference}`);
  }
  return candidates.length;
}

function findClosedBoundaryPoint(maze) {
  const polygon = maze.geometry.boundaryPolygon;
  for (let index = 0; index < polygon.length; index += 17) {
    const point = polygon[index];
    if (distance(point, maze.exit.position) < 0.2 || distance(point, maze.entrance.position) < 0.2) continue;
    const before = polygon[(index + polygon.length - 1) % polygon.length], after = polygon[(index + 1) % polygon.length];
    const tangent = { x: after.x - before.x, y: after.y - before.y }, length = Math.hypot(tangent.x, tangent.y);
    for (const sign of [-1, 1]) {
      const outward = { x: sign * tangent.y / length, y: -sign * tangent.x / length };
      const candidate = { x: point.x + outward.x * 0.09, y: point.y + outward.y * 0.09 };
      if (!pointInHeartPolygonForReference(candidate, polygon)) return candidate;
    }
  }
  throw new Error('could not find a non-opening exterior boundary probe');
}

function compareSweeps(maze, count = 4) {
  const candidates = maze.nodes;
  let comparisons = 0;
  for (let index = 0; index < count; index++) {
    const node = candidates[Math.floor(random() * candidates.length)];
    let start = null;
    for (let attempt = 0; attempt < 12 && !start; attempt++) {
      const point = { x: node.x + (random() - 0.5) * 0.04, y: node.y + (random() - 0.5) * 0.04 };
      if (maze.geometry.isLegalPoint(point) && referenceHeartIsLegalPoint(maze, point)) start = point;
    }
    if (!start) throw new Error(`no off-center legal start near region ${node.id}`);
    const angle = random() * Math.PI * 2, length = 0.012 + random() * 0.045;
    const delta = { x: Math.cos(angle) * length, y: Math.sin(angle) * length };
    const target = { x: start.x + delta.x, y: start.y + delta.y };
    const referenceAllows = referenceHeartSweepIsLegal(maze, start, target);
    const trace = createTraceSession({ ...maze, start });
    const pointer = maze.seed + 0x10000 + index;
    trace.beginSteering(pointer);
    const result = trace.steer(pointer, delta);
    if (referenceAllows && (result.blocked || distance(trace.position, target) > 1e-5)) sweepFalsePositive++;
    if (!referenceAllows && !result.blocked) sweepFalseNegative++;
    if (referenceAllows !== (!result.blocked && distance(trace.position, target) <= 1e-5)) {
      throw new Error(`rendered-wall sweep disagreement at region ${node.id}, productionBlocked=${result.blocked}, referenceAllows=${referenceAllows}`);
    }
    comparisons++; sweepComparisons++;
  }
  return comparisons;
}

function compareOffCenterPassages(maze) {
  let comparisons = 0;
  for (const edge of maze.edges) {
    const index = Math.floor(edge.points.length / 2), center = edge.points[index];
    const deltaTangent = { x: edge.points[index + 1].x - edge.points[index - 1].x,
      y: edge.points[index + 1].y - edge.points[index - 1].y };
    const tangentLength = Math.hypot(deltaTangent.x, deltaTangent.y);
    if (!tangentLength) throw new Error(`edge ${edge.id} has a degenerate midpoint tangent`);
    const tangent = { x: deltaTangent.x / tangentLength, y: deltaTangent.y / tangentLength };
    const normal = { x: -tangent.y, y: tangent.x };
    const offset = [-0.022, 0, 0.022][(maze.seed + edge.id) % 3];
    const start = { x: center.x + normal.x * offset, y: center.y + normal.y * offset };
    const productionPoint = maze.geometry.isLegalPoint(start), referencePoint = referenceHeartIsLegalPoint(maze, start);
    if (productionPoint !== referencePoint) {
      if (!productionPoint && referencePoint) falsePositive++; else falseNegative++;
      throw new Error(`off-center point disagreement at edge ${edge.id}, offset ${offset}`);
    }
    if (!productionPoint) throw new Error(`ordinary corridor edge ${edge.id} rejects a legal lateral position`);
    const delta = { x: tangent.x * 0.006, y: tangent.y * 0.006 }, target = { x: start.x + delta.x, y: start.y + delta.y };
    const referenceAllows = referenceHeartSweepIsLegal(maze, start, target);
    const trace = createTraceSession({ ...maze, start }), pointer = maze.seed + 0x40000 + edge.id;
    trace.beginSteering(pointer);
    const result = trace.steer(pointer, delta), productionAllows = !result.blocked && distance(trace.position, target) < 1e-5;
    if (productionAllows !== referenceAllows) {
      if (!productionAllows && referenceAllows) sweepFalsePositive++; else sweepFalseNegative++;
      throw new Error(`off-center sweep disagreement at edge ${edge.id}, offset ${offset}`);
    }
    if (!productionAllows) throw new Error(`legal off-center movement was rejected at edge ${edge.id}`);
    offCenterSamples++; sweepComparisons++; comparisons++;
  }
  return comparisons;
}

for (let offset = 0; offset < SAMPLE_COUNT; offset++) {
  const seed = firstSeed + offset, started = performance.now();
  try {
    const maze = createHeartMaze({ seed });
    if (fingerprints.has(maze.layoutFingerprint)) throw new Error(`duplicate fingerprint ${maze.layoutFingerprint}`);
    fingerprints.add(maze.layoutFingerprint);
    if (maze.quality.exitInternalDegree !== 1 || maze.quality.exitGatedCells !== 0 || maze.quality.cycleRank !== HEART_MAZE_CONSTANTS.targetCycleRank) throw new Error('terminal exit or graph topology invariant failed');
    if (maze.quality.minimumUsableCenterWidth < 0.055) throw new Error('usable doorway clearance fell below the chosen floor');
    if (maze.geometry.corridorWidthMeasurements.length !== maze.edges.length) throw new Error('not every passage has an ordinary rendered-width measurement');
    for (const sample of maze.geometry.corridorWidthMeasurements) ordinaryWidthSamples.push(sample.width);
    const crossSections = measureRenderedCorridorWidths(maze, [0.2, 0.4, 0.6, 0.8]);
    if (crossSections.length !== maze.edges.length * 4) throw new Error('rendered cross-section audit omitted a requested location');
    for (const section of crossSections) {
      if (section.missingBoundary) {
        if (!section.junction) { unboundedOrdinarySections++; throw new Error(`ordinary cross-section ${section.edgeId}@${section.fraction} has no opposing rendered wall`); }
        unboundedJunctionSections++;
        continue;
      }
      if (section.junction) junctionWidthSamples.push(section.width);
      else independentOrdinaryWidthSamples.push(section.width);
    }
    for (const edge of maze.edges) for (const from of [edge.a, edge.b]) {
      for (const point of getHeartPassagePolyline(maze, edge.id, from)) if (!maze.geometry.isLegalPoint(point, 0.002)) throw new Error(`selected passage ${edge.id} from ${from} has an inaccessible point`);
    }
    const oracleSamples = compareReference(maze, 20);
    const offCenterPassageSamples = compareOffCenterPassages(maze);
    const sweepSamples = compareSweeps(maze);
    const trace = replaySolution(maze);
    if (trace.stroke.length < 5 || distance(trace.stroke.at(-1), maze.exit.outside) > 1e-7) throw new Error('final outward ink is missing or discontinuous');
    const blockedOutside = findClosedBoundaryPoint(maze);
    if (maze.geometry.isLegalPoint(blockedOutside)) throw new Error('unauthorized exterior point was accepted');
    pointReferenceSamples += oracleSamples;
    rows.push({ seed, shapeId: maze.shapeId, fingerprint: maze.layoutFingerprint, nodeCount: maze.nodes.length,
      edgeCount: maze.edges.length, cycleRank: maze.quality.cycleRank, solutionLength: maze.quality.solutionLength,
      meaningfulDecisions: maze.quality.meaningfulDecisions, routeJunctions: maze.quality.routeJunctions,
      optionalBranches: maze.quality.optionalBranches, largestOptionalBranch: maze.quality.largestOptionalBranch,
      largestOptionalDepth: maze.quality.largestOptionalDepth,
      entranceNode: maze.entrance.node, exitNode: maze.exit.node,
      entranceX: maze.entrance.position.x, entranceY: maze.entrance.position.y,
      entranceNormalAngle: maze.entrance.angle, exitX: maze.exit.position.x, exitY: maze.exit.position.y,
      exitNormalAngle: maze.exit.angle,
      deadEnds: maze.quality.deadEnds, leftLobe: maze.quality.upperLobeUse[0], rightLobe: maze.quality.upperLobeUse[1],
      usableClearance: maze.quality.minimumUsableCenterWidth, exitDegree: maze.quality.exitInternalDegree,
      exitGatedCells: maze.quality.exitGatedCells, attempts: maze.generationAttempts,
      generationMs: Number(maze.generationDurationMs.toFixed(3)), traceComplete: true,
      oracleSamples, offCenterPassageSamples, sweepSamples, durationMs: Number((performance.now() - started).toFixed(3)) });
  } catch (error) {
    failures.push({ seed, reason: error instanceof Error ? error.message : String(error) });
    rows.push({ seed, failed: true, reason: error instanceof Error ? error.message : String(error) });
  }
  if ((offset + 1) % 25 === 0) console.log(`Heart Phase 6 audit: ${offset + 1}/${SAMPLE_COUNT}, valid ${completionCount}, failures ${failures.length}`);
}

const sorted = key => rows.filter(row => !row.failed).map(row => row[key]).sort((a, b) => a - b);
const percentile = (values, p) => values.length ? values[Math.ceil(p * values.length) - 1] : null;
const summaryFor = key => { const values = sorted(key); return values.length ? {
  min: values[0], mean: values.reduce((sum, value) => sum + value, 0) / values.length,
  median: percentile(values, 0.5), p10: percentile(values, 0.1), p90: percentile(values, 0.9), p95: percentile(values, 0.95), max: values.at(-1),
} : null; };
const summaryValues = values => {
  const sortedValues = [...values].sort((a, b) => a - b);
  return sortedValues.length ? { count: sortedValues.length, min: sortedValues[0], mean: sortedValues.reduce((sum, value) => sum + value, 0) / sortedValues.length,
    median: percentile(sortedValues, 0.5), p10: percentile(sortedValues, 0.1), p90: percentile(sortedValues, 0.9), max: sortedValues.at(-1) } : null;
};
const valid = rows.filter(row => !row.failed), audit = {
  format: 'maze-adventure-heart-phase6b-uniform-width-audit-v1', generatedAt: new Date().toISOString(),
  sampleRange: { firstSeed, lastSeed: firstSeed + SAMPLE_COUNT - 1 }, requestedSamples: SAMPLE_COUNT,
  validSamples: valid.length, invalidSamples: failures.length, uniqueFingerprints: fingerprints.size,
  completedTraces: completionCount, traceFailures: failures.length, collisionReferenceComparisons: pointReferenceSamples,
  falsePositiveRejections: falsePositive, falseNegativePenetrations: falseNegative,
  renderedWallSweepComparisons: sweepComparisons,
  renderedWallSweepFalsePositiveRejections: sweepFalsePositive, renderedWallSweepFalseNegativePenetrations: sweepFalseNegative,
  offCenterPassageSweeps: offCenterSamples,
  productionOrdinaryCorridorWidths: summaryValues(ordinaryWidthSamples), independentOrdinaryRenderedWidths: summaryValues(independentOrdinaryWidthSamples),
  junctionTransitionWidths: summaryValues(junctionWidthSamples), unboundedJunctionSections, unboundedOrdinarySections,
  generationAttempts: summaryFor('attempts'), generationDurationMs: summaryFor('generationMs'),
  totalSampleDurationMs: summaryFor('durationMs'), solutionLength: summaryFor('solutionLength'),
  meaningfulDecisions: summaryFor('meaningfulDecisions'), routeJunctions: summaryFor('routeJunctions'),
  optionalBranches: summaryFor('optionalBranches'), largestOptionalBranch: summaryFor('largestOptionalBranch'),
  largestOptionalDepth: summaryFor('largestOptionalDepth'),
  deadEnds: summaryFor('deadEnds'), usableClearance: summaryFor('usableClearance'),
      lobeCoverage: { left: valid.filter(row => row.leftLobe).length, right: valid.filter(row => row.rightLobe).length,
    both: valid.filter(row => row.leftLobe && row.rightLobe).length },
  constants: HEART_MAZE_CONSTANTS, failures,
};
const docsDir = join(dirname(fileURLToPath(import.meta.url)), '../docs/heart-phase6b-audit');
await mkdir(docsDir, { recursive: true });
await writeFile(join(docsDir, 'seed-results.json'), `${JSON.stringify(audit, null, 2)}\n`);
await writeFile(join(docsDir, 'seed-results.csv'), `${Object.keys(rows[0] ?? { seed: 0 }).join(',')}\n${rows.map(row => Object.values(row).map(value => typeof value === 'string' ? `"${value.replaceAll('"', '""')}"` : value ?? '').join(',')).join('\n')}\n`);
console.log(JSON.stringify(audit, null, 2));
if (failures.length || valid.length !== SAMPLE_COUNT || fingerprints.size !== SAMPLE_COUNT) process.exitCode = 1;
