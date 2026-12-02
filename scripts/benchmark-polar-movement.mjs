import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createIncrementalInkPathBuffer } from '../src/incremental-ink.js';
import { tracePathData } from '../src/trace-rendering.js';

const frames = 120;
const lengths = [256, 1_000, 5_000, 10_000, 30_000];
const percentile = (values, fraction) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)];
const summarize = values => ({ medianMs: percentile(values, 0.5), p95Ms: percentile(values, 0.95), maxMs: Math.max(...values) });
const pointsFor = count => Array.from({ length: count }, (_, index) => ({
  x: 200 + Math.cos(index * 0.023) * (80 + (index % 31) * 0.1),
  y: 200 + Math.sin(index * 0.023) * (80 + (index % 31) * 0.1),
}));
const results = [];

for (const pointCount of lengths) {
  const points = pointsFor(pointCount), ink = createIncrementalInkPathBuffer({ maxPointsPerPath: 256 });
  ink.append(points);
  // Warm both code paths before recording the same number of append frames.
  for (let index = 0; index < 10; index++) {
    points.push({ x: 200 + index / 10, y: 200 - index / 10 });
    tracePathData(points);
    ink.append(points);
  }
  const fullRebuildMs = [], incrementalMs = [];
  for (let index = 0; index < frames; index++) {
    points.push({ x: 200 + Math.sin(index) * 5, y: 200 + Math.cos(index) * 5 });
    let started = performance.now(); tracePathData(points); fullRebuildMs.push(performance.now() - started);
    started = performance.now(); ink.append(points); incrementalMs.push(performance.now() - started);
  }
  results.push({ pointCount, frames, fullPathRebuild: summarize(fullRebuildMs), boundedIncrementalAppend: summarize(incrementalMs),
    p95Speedup: Number((percentile(fullRebuildMs, 0.95) / Math.max(percentile(incrementalMs, 0.95), 1e-9)).toFixed(2)),
    method: 'Node workstation path-string benchmark; excludes SVG DOM setAttribute, style, rasterization, and browser frame scheduling.' });
}

const report = { benchmark: 'Organic Circle permanent ink serialization', generatedAt: new Date().toISOString(), framesPerLength: frames, results };
await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/CIRCLE_PHASE5_MOVEMENT_BENCHMARK.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
