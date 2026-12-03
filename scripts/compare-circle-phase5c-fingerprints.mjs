import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getShape } from '../src/shapes.js';

const root = dirname(fileURLToPath(import.meta.url));
const baselinePath = join(root, '../docs/CIRCLE_PHASE5C_500_SEED_AUDIT.json');
const outputPath = join(root, '../docs/heart-phase6-audit/circle-fingerprint-comparison.json');
const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
if (baseline.seedRange?.first !== 0 || baseline.seedRange?.last !== 499 || baseline.seeds?.length !== 500) {
  throw new Error('The Phase 5C Circle baseline must contain exactly seeds 0–499.');
}

const circle = getShape('circle');
const comparisons = [];
for (const row of baseline.seeds) {
  const maze = circle.generator(() => 0.5, row.seed, 'chosen');
  comparisons.push({ seed: row.seed, previous: row.fingerprint, current: maze.layoutFingerprint,
    matched: row.fingerprint === maze.layoutFingerprint });
}

const mismatches = comparisons.filter(row => !row.matched);
const report = {
  audit: 'Heart Phase 6 Circle fingerprint regression comparison',
  generatedAt: new Date().toISOString(),
  baseline: 'docs/CIRCLE_PHASE5C_500_SEED_AUDIT.json',
  productionPath: 'getShape("circle").generator(() => 0.5, seed, "chosen")',
  seedRange: { first: 0, last: 499 },
  compared: comparisons.length,
  matched: comparisons.length - mismatches.length,
  mismatches,
  comparisons,
};
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ compared: report.compared, matched: report.matched, mismatches: mismatches.length, outputPath }, null, 2));
if (mismatches.length || comparisons.length !== 500) process.exitCode = 1;
