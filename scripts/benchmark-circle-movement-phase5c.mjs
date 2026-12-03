import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createSteeringController } from '../src/continuous-steering.js';
import { createTraceSession } from '../src/tracing.js';
import { getMazeGridGeometry } from '../src/coordinates.js';
import { createIncrementalInkPathBuffer } from '../src/incremental-ink.js';
import { createPolarCircleMaze, polarPointToSvg } from '../src/polar-maze.js';

const VIEWPORT = Object.freeze({ width: 390, height: 844, renderedMazeSvgWidth: 346.8 });
const circle = createPolarCircleMaze({ seed: 41 });
const summarize = values => {
  const sorted = [...values].sort((a, b) => a - b), pick = p => sorted[Math.floor((sorted.length - 1) * p)] ?? 0;
  return sorted.length ? { count: sorted.length, medianMs: pick(.5), p95Ms: pick(.95), p99Ms: pick(.99), maxMs: sorted.at(-1) } : null;
};
function movementAtCadence(intervals, elapsedTargetSeconds = .2) {
  const trace = createTraceSession({ ...circle, start: { x: 0, y: 0 } }, { collectMetrics: true });
  const controller = createSteeringController();
  controller.setSpeedProfile('circle-phase5c-benchmark', circle.unitsPerSecond);
  const pointer = 9941; controller.begin(pointer, { x: 0, y: 0 }); trace.beginSteering(pointer);
  controller.update(pointer, { x: 76, y: 0 }); controller.advance(pointer, 0);
  let timestamp = 0, frames = 0;
  const frameIntervalsMs = [], processingMs = [], queryMs = []; let geometryQueries = 0, requestedDistance = 0, acceptedDistance = 0;
  while (timestamp < elapsedTargetSeconds * 1000 - 1e-8 && frames < 1000) {
    const dt = Math.min(intervals[frames % intervals.length], elapsedTargetSeconds * 1000 - timestamp);
    timestamp += dt; frameIntervalsMs.push(dt);
    const started = performance.now(), delta = controller.advance(pointer, timestamp), result = trace.steer(pointer, delta);
    processingMs.push(performance.now() - started); queryMs.push(result.movementMetrics.geometryQueryMs);
    geometryQueries += result.movementMetrics.geometryQueries;
    requestedDistance += Math.hypot(delta.x, delta.y); acceptedDistance += result.movementMetrics.acceptedDistance;
    if (result.blocked) throw new Error(`Circle open-center benchmark unexpectedly blocked at frame ${frames}.`);
    frames++;
  }
  const distance = trace.position.x;
  controller.end(pointer); trace.end(pointer);
  return { frames, elapsedMs: timestamp, expectedDistanceWorld: circle.unitsPerSecond * timestamp / 1000,
    actualDistanceWorld: distance, requestedDistanceWorld: requestedDistance, acceptedDistanceWorld: acceptedDistance,
    movementErrorWorld: distance - circle.unitsPerSecond * timestamp / 1000,
    frameIntervalMs: summarize(frameIntervalsMs), frameProcessing: summarize(processingMs),
    collisionQuery: summarize(queryMs), geometryQueries, screenDistanceCssAtReference: distance * VIEWPORT.renderedMazeSvgWidth / (2 * circle.geometry.worldViewRadius) };
}

const cadenceCases = [
  { name: '30 Hz', intervals: [1000 / 30] }, { name: '60 Hz', intervals: [1000 / 60] },
  { name: '90 Hz', intervals: [1000 / 90] }, { name: '120 Hz', intervals: [1000 / 120] },
  { name: 'irregular 8/15/16/10 ms', intervals: [8, 15, 16, 10] },
  { name: '70 ms stall, existing 50 ms cap', intervals: [16, 17, 70, 15, 9] },
];
const movement = cadenceCases.map(item => ({ cadence: item.name, ...movementAtCadence(item.intervals) }));

const svgScale = VIEWPORT.renderedMazeSvgWidth / 400;
const classic = [
  { difficulty: 'Easy', width: 7, height: 7, cellsPerSecond: 1.725 },
  { difficulty: 'Medium', width: 10, height: 10, cellsPerSecond: 2 },
  { difficulty: 'Hard', width: 15, height: 15, cellsPerSecond: 2.5 },
  { difficulty: 'Expert', width: 20, height: 20, cellsPerSecond: 3 },
].map(item => {
  const grid = getMazeGridGeometry(item.width, item.height, 400, 24);
  const cellPixels = grid.cellSize * svgScale;
  return { ...item, cellPixelsAt390x844: cellPixels, maxMovementCssPixelsPerSecond: cellPixels * item.cellsPerSecond };
});
const circleCssSpeed = circle.unitsPerSecond * VIEWPORT.renderedMazeSvgWidth / (2 * circle.geometry.worldViewRadius);

const longInk = [];
for (const targetPointCount of [100, 1000, 5000, 10000, 30000]) {
  const buffer = createIncrementalInkPathBuffer({ maxPointsPerPath: 256 }), points = [], appendMs = [];
  const heapBefore = process.memoryUsage().heapUsed, started = performance.now();
  for (let index = 0; index < targetPointCount; index++) {
    const angle = index * .004, radius = .3 + (index % 1700) * .00002;
    points.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    const appendStarted = performance.now();
    buffer.append(points, point => polarPointToSvg(point, 400));
    appendMs.push(performance.now() - appendStarted);
  }
  const elapsedMs = performance.now() - started, heapAfter = process.memoryUsage().heapUsed;
  longInk.push({ acceptedInkPoints: points.length, svgPathChunks: buffer.chunkCount,
    totalBufferTimeMs: elapsedMs, perAppend: summarize(appendMs), heapDeltaBytes: heapAfter - heapBefore,
    maxPointsPerPath: 256, renderedDomAndRasterizationMeasured: false });
}

const report = {
  benchmark: 'Circle Phase 5C movement cadence and append-only ink buffer; workstation Node measurements only',
  seed: circle.seed, fingerprint: circle.layoutFingerprint, densityProfile: circle.geometry.densityProfile,
  speedWorldUnitsPerSecond: circle.unitsPerSecond, deadZonePixels: 10, fullDeflectionPixels: 76, curveExponent: 1.15, frameCapMs: 50,
  viewportReference: VIEWPORT, screenSpaceSpeedComparisonAt390x844: { classic, circleCssPixelsPerSecond: circleCssSpeed },
  movementCadence: movement,
  longSessionInkBuffer: longInk,
  limits: ['Node timings exclude display scheduling, SVG DOM mutation, paint, rasterization, WebKit, and physical iPhone load. Frame intervals are simulated.',
    'The ink benchmark exercises the production incremental path-buffer module with realistic full-history array calls; it does not benchmark an actual browser DOM.'],
};
await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/CIRCLE_PHASE5C_MOVEMENT_BENCHMARK.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ screenSpaceSpeedComparisonAt390x844: report.screenSpaceSpeedComparisonAt390x844,
  movementCadence: report.movementCadence, longSessionInkBuffer: report.longSessionInkBuffer,
  output: 'docs/CIRCLE_PHASE5C_MOVEMENT_BENCHMARK.json' }, null, 2));
