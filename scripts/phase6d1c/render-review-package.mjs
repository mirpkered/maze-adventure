import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '../..');
const assets = path.join(root, 'docs/assets/heart-phase6d1c');
const priorAssets = path.join(root, 'docs/assets');
const circleSheetPath = path.join(priorAssets, 'CIRCLE_PHASE5_PHASE5_20.svg');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = path.join(os.tmpdir(), 'maze-heart-phase6d1c-render');

await mkdir(assets, { recursive: true });

function dataUri(text, mime = 'image/svg+xml') {
  return `data:${mime};base64,${Buffer.from(text).toString('base64')}`;
}

async function svg(name) {
  return readFile(path.join(assets, name), 'utf8');
}

async function g6svg(name) {
  return readFile(path.join(assets, 'g6', name), 'utf8');
}

function panel({ x, y, title, subtitle, source, imageHeight = 410 }) {
  const top = y + 34;
  const uri = dataUri(source);
  return `<g><rect x="${x}" y="${y}" width="400" height="${imageHeight + 56}" rx="10" fill="#fffdf7" stroke="#d8d0bc"/><text x="${x + 15}" y="${y + 24}" font-family="Arial,sans-serif" font-size="18" fill="#493e34">${title}</text><text x="${x + 15}" y="${y + 42}" font-family="Arial,sans-serif" font-size="11" fill="#806d5b">${subtitle}</text><image x="${x}" y="${top}" width="400" height="${imageHeight}" href="${uri}" preserveAspectRatio="xMidYMid meet"/></g>`;
}

function page(title, width, height, children) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#eee8da"/><text x="24" y="34" font-family="Arial,sans-serif" font-size="23" font-weight="700" fill="#26382d">${title}</text>${children}</svg>`;
}

const circleSheet = await readFile(circleSheetPath, 'utf8');
const match = circleSheet.match(/<svg x="9" y="32" width="400" height="400" viewBox="0 0 400 400">([\s\S]*?)<\/svg>/);
if (!match) throw new Error('Could not extract accepted Circle seed 0 from the historical comparison sheet.');
const circleReference = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="#fffdf7"/>${match[1]}<text x="200" y="405" text-anchor="middle" font-family="Arial" font-size="5" fill="#806d5b">Accepted Phase 5 Circle · seed 0 · read-only comparison</text></svg>`;
await writeFile(path.join(assets, 'accepted-circle-seed-0.svg'), circleReference);

const selected = [0, 1, 2, 3, 7, 9];
for (const seed of selected) {
  const source = await svg(`g4-c2-maze-seed-${seed}.svg`);
  await screenshot(source, `g4-c2-maze-seed-${seed}.png`);
}
for (const name of [
  'g4-c2-lane-template.svg',
  'g4-c2-partition.svg',
  'g4-c2-width-diagnostic.svg',
  'g4-c2-clearance-diagnostic.svg',
  'g4-c2-graph-route-seed-0.svg',
  'g4-c2-maze-solved-seed-0.svg',
  'accepted-circle-seed-0.svg',
  'g5-c2-partition.svg',
  'g5-c2-maze-seed-0.svg',
]) {
  const source = await svg(name);
  await screenshot(source, name.replace(/\.svg$/i, '.png'));
}
for (const seed of [1, 2, 3, 7, 9]) {
  await screenshot(await g6svg(`g6-c2-maze-seed-${seed}.svg`), `g6-c2-maze-seed-${seed}.png`);
}
for (const name of [
  'g6-c2-lane-template.svg',
  'g6-c2-partition.svg',
  'g6-c2-width-diagnostic.svg',
  'g6-c2-clearance-diagnostic.svg',
  'g6-c2-density-diagnostic.svg',
  'g6-c2-graph-route-seed-1.svg',
  'g6-c2-maze-solved-seed-1.svg',
]) {
  await screenshot(await g6svg(name), name.replace(/\.svg$/i, '.png'));
}

const overview = [
  ['Accepted Circle · seed 0', 'Read-only reference', await svg('accepted-circle-seed-0.svg')],
  ['G1 · curved strips', 'Earlier concept · row dominance', await svg('g1-c2-maze-seed-0.svg')],
  ['G2 · lobe arcs + spine', 'Earlier concept · fragmentary regions', await svg('g2-c2-maze-seed-0.svg')],
  ['G3 · offset bands', 'Earlier concept · rejected offset structure', await svg('g3-c2-maze-seed-0.svg')],
  ['G4 · crossed authored curves', 'Seed 0 · strongest current research draft', await svg('g4-c2-maze-seed-0.svg')],
  ['G5 · paired lobe arches', 'Seed 0 · rejected as sparse', await svg('g5-c2-maze-seed-0.svg')],
];
const comparisonChildren = overview.map(([title, subtitle, source], i) => panel({
  x: 24 + (i % 3) * 416,
  y: 54 + Math.floor(i / 3) * 478,
  title,
  subtitle,
  source,
})).join('');
await writeReview('heart-phase6d1c-architecture-comparison', page('Heart curved-wall research · architecture comparison', 1280, 1020, comparisonChildren));

const contactChildren = [];
for (let i = 0; i < 6; i++) {
  const seed = selected[i];
  contactChildren.push(panel({
    x: 24 + (i % 2) * 616,
    y: 54 + Math.floor(i / 2) * 478,
    title: `G4 · seed ${seed}`,
    subtitle: 'Same fixed wall template · procedurally carved openings',
    source: await svg(`g4-c2-maze-seed-${seed}.svg`),
  }));
}
await writeReview('heart-phase6d1c-g4-layouts', page('G4 · representative seeded layouts', 1280, 1540, contactChildren.join('')));

const circle = await svg('accepted-circle-seed-0.svg');
const g4 = await svg('g4-c2-maze-seed-0.svg');
const compareChildren =
  panel({ x: 24, y: 64, title: 'Accepted Circle · seed 0', subtitle: 'Phase 5 polar maze · reference only', source: circle }) +
  panel({ x: 440, y: 64, title: 'Heart G4 · seed 0', subtitle: 'Authored curved-wall arrangement · research only', source: g4 });
await writeReview('heart-phase6d1c-circle-comparison', page('Accepted Circle and current Heart research', 864, 550, compareChildren));

const focusedComparison =
  panel({ x: 24, y: 64, title: 'G4 · two crossed wall families', subtitle: 'Upper and middle body well populated; lower taper is sparse', source: g4 }) +
  panel({ x: 440, y: 64, title: 'G6 · three authored wall families', subtitle: 'Adds a lower-body return family; increased region count', source: await g6svg('g6-c2-maze-seed-1.svg') });
await writeReview('heart-phase6d1c-g4-g6-comparison', page('Focused template refinement · G4 to G6', 864, 550, focusedComparison));

const g6ContactChildren = [];
for (const seed of [1, 2, 3, 7, 9]) {
  g6ContactChildren.push(panel({
    x: 24 + ((seed === 1 || seed === 2) ? [1, 2].indexOf(seed) * 616 : (seed === 3 || seed === 7) ? [3, 7].indexOf(seed) * 616 : 0),
    y: 54 + ((seed === 1 || seed === 2) ? 0 : (seed === 3 || seed === 7) ? 478 : 956),
    title: `G6 · seed ${seed}`,
    subtitle: 'Same authored lane template · deterministic wall carving',
    source: await g6svg(`g6-c2-maze-seed-${seed}.svg`),
  }));
}
await writeReview('heart-phase6d1c-g6-layouts', page('G6 · representative seeded layouts', 1280, 1540, g6ContactChildren.join('')));

const silhouetteSource = await readFile(path.join(priorAssets, 'heart-phase6d/heart-phase6d-silhouettes.svg'), 'utf8');
await writeFile(path.join(assets, 'heart-phase6d1c-silhouettes.svg'), silhouetteSource);
await screenshot(silhouetteSource, 'heart-phase6d1c-silhouettes.png');

async function writeReview(name, source) {
  const target = path.join(assets, `${name}.svg`);
  await writeFile(target, source);
  await screenshot(source, `${name}.png`);
}

async function screenshot(source, filename) {
  const temporarySvg = path.join(os.tmpdir(), `maze-${process.pid}-${filename.replace(/[^a-z0-9.-]/gi, '-')}.svg`);
  const target = path.join(assets, filename);
  const width = Number(source.match(/<svg\b[^>]*\bwidth="(\d+)"/)?.[1] ?? 800);
  const height = Number(source.match(/<svg\b[^>]*\bheight="(\d+)"/)?.[1] ?? 820);
  await writeFile(temporarySvg, source);
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    `--user-data-dir=${profile}`, '--force-device-scale-factor=1', `--window-size=${width},${height}`,
    `--screenshot=${target}`, pathToFileURL(temporarySvg).href,
  ];
  execFileSync(chrome, args, { stdio: 'ignore', timeout: 30000 });
}

console.log(JSON.stringify({ exportedSeeds: selected, output: assets }, null, 2));
