import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createSteeringController } from '../src/continuous-steering.js';
import { createPolarCircleMaze } from '../src/polar-maze.js';
import { createOrganicTraceSession, ORGANIC_INK_SAMPLE_DISTANCE } from '../src/organic-tracing.js';

const maze = createPolarCircleMaze({ seed: 41 });
const legacyInkSampleDistance = 0.004;
const screenScale390 = 346.8 / (2 * maze.geometry.worldViewRadius);
const summarize = values => {
  const ordered = [...values].sort((a, b) => a - b);
  const percentile = fraction => ordered[Math.floor((ordered.length - 1) * fraction)] ?? 0;
  return ordered.length ? { count: ordered.length, median: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: ordered.at(-1) } : null;
};

function run(intervals, inkSampleDistance) {
  const trace = createOrganicTraceSession({ ...maze, start: { x: 0, y: 0 } }, { collectMetrics: true, inkSampleDistance });
  const controller = createSteeringController();
  controller.setSpeedProfile('phase5b-benchmark', maze.unitsPerSecond);
  const pointer = 505;
  controller.begin(pointer, { x: 0, y: 0 });
  trace.beginSteering(pointer);
  controller.update(pointer, { x: 76, y: 0 });
  controller.advance(pointer, 0);
  const elapsedIntervals = [], requestedDistances = [], acceptedDistances = [], processingTimes = [], queryTimes = [], strokeIntervals = [];
  let timestamp = 0, blockedFrames = 0, frames = 0;
  const target = 0.09;
  while (trace.position.x < target && frames < 80) {
    const intervalMs = intervals[frames % intervals.length];
    timestamp += intervalMs;
    elapsedIntervals.push(intervalMs);
    const started = performance.now();
    const movement = controller.advance(pointer, timestamp);
    const result = trace.steer(pointer, movement);
    processingTimes.push(performance.now() - started);
    queryTimes.push(result.movementMetrics.geometryQueryMs);
    requestedDistances.push(Math.hypot(movement.x, movement.y));
    acceptedDistances.push(result.movementMetrics.acceptedDistance);
    if (result.blocked) blockedFrames++;
    frames++;
  }
  for (let index = 1; index < trace.stroke.length; index++) strokeIntervals.push(Math.hypot(trace.stroke[index].x - trace.stroke[index - 1].x, trace.stroke[index].y - trace.stroke[index - 1].y) * screenScale390);
  const position = { ...trace.position }, durationSeconds = timestamp / 1000;
  controller.end(pointer); trace.end(pointer);
  return {
    frames, elapsedMs: timestamp, actualDistance: position.x, targetDistance: target,
    averageAcceptedSpeed: position.x / durationSeconds,
    requestedDistance: requestedDistances.reduce((sum, value) => sum + value, 0),
    acceptedDistance: acceptedDistances.reduce((sum, value) => sum + value, 0),
    blockedFrames, permanentInkPoints: trace.stroke.length,
    frameIntervalMs: summarize(elapsedIntervals),
    processingMs: summarize(processingTimes), tracerMs: summarize(queryTimes),
    inkSpacingCssPxAt390: summarize(strokeIntervals),
    noCollisionOrWallChange: blockedFrames === 0 && position.x >= target,
  };
}

const scenarios = [
  { name: '30 Hz', intervals: [1000 / 30] },
  { name: '60 Hz', intervals: [1000 / 60] },
  { name: '120 Hz', intervals: [1000 / 120] },
  { name: 'irregular with capped stall', intervals: [16, 17, 8.3, 24, 70, 9, 15, 33] },
];
const measurements = scenarios.map(scenario => ({
  scenario: scenario.name,
  legacyInkThreshold004: run(scenario.intervals, legacyInkSampleDistance),
  refinedInkThreshold0025: run(scenario.intervals, ORGANIC_INK_SAMPLE_DISTANCE),
}));
const report = {
  benchmark: 'Circle Phase 5B movement sampling against the production polar maze and organic tracer',
  seed: maze.seed, profile: maze.geometry.densityProfile, speedWorldUnitsPerSecond: maze.unitsPerSecond,
  deadZonePixels: 10, maximumDeflectionPixels: 76, speedExponent: 1.15, frameCapMs: 50,
  inkSampleDistanceBefore: legacyInkSampleDistance, inkSampleDistanceAfter: ORGANIC_INK_SAMPLE_DISTANCE,
  screenScale390CssPixelsPerWorldUnit: screenScale390,
  method: 'Deterministic Node simulation of actual Continuous Steering controller + production Circle tracer. Starts in the open center region and traces a straight accepted segment; frame pacing is simulated, browser SVG/DOM scheduling and iPhone rendering are excluded.',
  measurements,
};
await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/CIRCLE_PHASE5B_MOVEMENT_BENCHMARK.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ profile: report.profile, measurements }, null, 2));
