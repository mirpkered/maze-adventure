import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createTraceSession } from '../src/tracing.js';

const source = await readFile(new URL('../src/polar-maze.js', import.meta.url), 'utf8');
const profiles = [
  { key: 'phase5Baseline', letter: 'A', full: 100 },
  { key: 'sixBandBalanced', letter: 'B', full: 100 },
  { key: 'sevenBandExperimental', letter: 'C', full: 0 },
  { key: 'eightBandExperimental', letter: 'D', full: 0 },
];
const activeProfileLine = 'const ACTIVE_DENSITY_PROFILE = POLAR_CIRCLE_DENSITY_PROFILES.sixBandBalanced;';
const imported = new Map();
for (const profile of profiles) {
  const variant = source.replace(activeProfileLine,
    `const ACTIVE_DENSITY_PROFILE = POLAR_CIRCLE_DENSITY_PROFILES.${profile.key};`);
  if (variant === source && profile.key !== 'sixBandBalanced') throw new Error(`Could not load development profile ${profile.key}.`);
  imported.set(profile.key, await import(`data:text/javascript;base64,${Buffer.from(variant).toString('base64')}`));
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mean = values => values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1);
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * p)];
const summarize = values => ({ min: Math.min(...values), mean: mean(values), median: percentile(values, .5), p95: percentile(values, .95), max: Math.max(...values) });
const assets = new URL('../docs/assets/', import.meta.url);
await mkdir(assets, { recursive: true });
const profileReports = [];

for (const profile of profiles) {
  const api = imported.get(profile.key);
  const description = api.POLAR_CIRCLE_DENSITY_PROFILES[profile.key];
  const radial = description.ringRadii.slice(1).map((outer, index) => outer - description.ringRadii[index]);
  const angular = description.ringRadii.slice(1).map((_, index) => 2 * description.ringRadii[index] * Math.sin(Math.PI / description.sectorCounts[index]));
  const nominalWidth = Math.min(...radial, ...angular);
  const footprint = api.POLAR_CIRCLE_CONSTANTS.requiredWallClearance;
  const legalWidth = nominalWidth - 2 * footprint;
  const safeAgainstBaseline = legalWidth >= 0.06054 - 1e-9;
  const previewCount = profile.full ? 20 : 20;
  const fullRecords = [], previewMazes = [];
  for (let seed = 0; seed < Math.max(profile.full, previewCount); seed++) {
    const started = performance.now();
    const maze = api.createPolarCircleMaze({ seed, selectionMode: 'chosen', maxAttempts: 28 });
    const durationMs = performance.now() - started;
    if (seed < previewCount) previewMazes.push({ maze, durationMs });
    if (seed >= profile.full) continue;
    const points = api.getPolarCircleSolutionPolyline(maze);
    const trace = createTraceSession(maze);
    if (!trace.beginSteering(seed + 1)) throw new Error(`${profile.key} seed ${seed} did not start a trace.`);
    let passed = true;
    for (let index = 1; index < points.length; index++) {
      const target = points[index], before = trace.position;
      const result = trace.steer(seed + 1, { x: target.x - before.x, y: target.y - before.y });
      if (result.blocked || result.complete !== (index === points.length - 1)) { passed = false; break; }
    }
    if (!passed || !trace.diagnostics.completionCommitted || !api.validatePolarCircleMaze(maze)) {
      throw new Error(`${profile.key} seed ${seed} failed generator/tracer validation.`);
    }
    fullRecords.push({ seed, fingerprint: maze.layoutFingerprint, durationMs, attempts: maze.generationAttempts,
      solutionLength: maze.quality.solutionLength, decisions: maze.quality.meaningfulDecisions,
      transitions: maze.quality.solutionTransitions, branches: maze.quality.branchCount,
      largestBranchDepth: maze.quality.largestOptionalDepth, deadEnds: maze.quality.deadEnds,
      cycleRank: maze.quality.cycleRank, wallSegments: maze.geometry.collisionSegments.length });
  }

  const width = 220, cellWidth = 230, cellHeight = 236, columns = 5, rows = 4;
  const sheet = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${columns * cellWidth} ${rows * cellHeight}">`,
    '<rect width="100%" height="100%" fill="#f3ead8"/>',
    '<style>text{font-family:Arial,sans-serif;fill:#383328}.wall{fill:none;stroke:#373329;stroke-width:2.7;stroke-linecap:round}</style>'];
  previewMazes.forEach(({ maze, durationMs }, index) => {
    const col = index % columns, row = Math.floor(index / columns), x = col * cellWidth + 5, y = row * cellHeight + 5;
    const geometry = api.polarWallGeometry(maze);
    sheet.push(`<g transform="translate(${x} ${y})"><rect width="${cellWidth - 10}" height="${cellHeight - 10}" rx="8" fill="#fbf7ed" stroke="#d0c4aa"/>`);
    sheet.push(`<g transform="translate(8 20) scale(.49)"><g class="wall">${geometry.boundaries.map(d => `<path d="${d}"/>`).join('')}${geometry.walls.map(d => `<path d="${d}"/>`).join('')}</g>`);
    sheet.push(`<circle cx="${geometry.start.x}" cy="${geometry.start.y}" r="5" fill="#b65d42"/><circle cx="${geometry.exit.x}" cy="${geometry.exit.y}" r="5" fill="#6b7e61"/></g>`);
    sheet.push(`<text x="8" y="225" font-size="11">${profile.letter} · seed ${maze.seed} · ${maze.quality.meaningfulDecisions} decisions · ${maze.quality.solutionTransitions} steps · ${durationMs.toFixed(0)} ms</text></g>`);
  });
  sheet.push('</svg>');
  const sheetPath = `docs/assets/circle-density-${profile.key}-seeds-0-19.svg`;
  await writeFile(new URL(`../${sheetPath}`, import.meta.url), `${sheet.join('')}\n`);
  const report = {
    profile: profile.key, id: description.id, sampleCount: fullRecords.length,
    previewSeeds: previewMazes.map(({ maze }) => maze.seed), nominalPassageWidth: nominalWidth,
    requiredHalfClearance: footprint, legalCenterWidth: legalWidth,
    legalCenterCss390: legalWidth * (346.8 / (2 * 1.16)),
    legalCenterCss320: legalWidth * (276.4 / (2 * 1.16)),
    playableClearanceVerdict: safeAgainstBaseline ? 'meets or exceeds Phase 5 minimum legal center width' : 'rejected: legal center width below Phase 5 baseline',
    visualContactSheet: sheetPath,
    metrics: fullRecords.length ? {
      uniqueLayouts: new Set(fullRecords.map(item => item.fingerprint)).size,
      generationMs: summarize(fullRecords.map(item => item.durationMs)),
      attempts: summarize(fullRecords.map(item => item.attempts)),
      solutionLength: summarize(fullRecords.map(item => item.solutionLength)),
      meaningfulDecisions: summarize(fullRecords.map(item => item.decisions)),
      solutionTransitions: summarize(fullRecords.map(item => item.transitions)),
      optionalBranches: summarize(fullRecords.map(item => item.branches)),
      largestOptionalBranchDepth: summarize(fullRecords.map(item => item.largestBranchDepth)),
      deadEnds: summarize(fullRecords.map(item => item.deadEnds)),
      cycleRank: summarize(fullRecords.map(item => item.cycleRank)),
      wallSegments: summarize(fullRecords.map(item => item.wallSegments)),
      allGeneratorAndTracerSamplesPassed: true,
    } : { status: 'visual/geometric preview only; full maze audit skipped after clearance rejection' },
    seeds: fullRecords,
  };
  profileReports.push(report);
  console.log(`${profile.letter} ${profile.key}: ${report.sampleCount} audited; legal center width ${legalWidth.toFixed(5)} world (${report.legalCenterCss390.toFixed(2)} CSS px @390); ${report.playableClearanceVerdict}`);
}

const output = { audit: 'Circle Phase 5B density profile comparison', seedRange: { first: 0, finalFullAuditSeed: 99, contactSheetFinalSeed: 19 }, profiles: profileReports };
await writeFile(new URL('../docs/CIRCLE_PHASE5B_PROFILE_COMPARISON.json', import.meta.url), `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote docs/CIRCLE_PHASE5B_PROFILE_COMPARISON.json and ${profiles.length} contact sheets.`);
