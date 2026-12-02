import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createOrganicCircleMaze, organicWallGeometry } from '../src/organic-maze.js';
import { createPolarCircleMaze, polarWallGeometry } from '../src/polar-maze.js';

const outputDirectory = resolve('docs/assets');
await mkdir(outputDirectory, { recursive: true });
const seeds = Array.from({ length: 20 }, (_, index) => index);
const tileWidth = 418, tileHeight = 438, columns = 4;

function svgDocument(title, side) {
  const rows = Math.ceil(seeds.length / columns), width = columns * tileWidth, height = rows * tileHeight + 52;
  const panels = seeds.map((seed, index) => {
    const x = (index % columns) * tileWidth, y = 52 + Math.floor(index / columns) * tileHeight;
    const maze = side === 'phase4d' ? createOrganicCircleMaze({ seed, selectionMode: 'chosen' }) : createPolarCircleMaze({ seed, selectionMode: 'chosen' });
    const geometry = side === 'phase4d' ? organicWallGeometry(maze) : polarWallGeometry(maze);
    const paths = [...geometry.boundaries, ...geometry.walls].map(d => `<path d="${d}"/>`).join('');
    const start = geometry.start, exit = geometry.exit;
    return `<g transform="translate(${x} ${y})"><rect width="${tileWidth - 8}" height="${tileHeight - 8}" rx="7" fill="#f8f4e8" stroke="#d8d0bc"/><text x="14" y="24" font-family="Arial" font-size="15" fill="#33453a">Seed ${seed} · ${maze.layoutFingerprint}</text><svg x="9" y="32" width="400" height="400" viewBox="0 0 400 400"><g fill="none" stroke="#384238" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g><circle cx="${start.x}" cy="${start.y}" r="4.1" fill="#bd6243"/><circle cx="${exit.x}" cy="${exit.y}" r="3.2" fill="#bd6243"/></svg></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#eae4d4"/><text x="18" y="34" font-family="Arial" font-size="24" font-weight="bold" fill="#26382d">${title}</text>${panels}</svg>`;
}

for (const [name, title] of [['phase4d', 'Phase 4D — Organic Circle · 20 seeded layouts'], ['phase5', 'Phase 5 — Polar Circle · 20 seeded layouts']]) {
  const path = resolve(outputDirectory, `CIRCLE_PHASE5_${name.toUpperCase()}_20.svg`);
  await writeFile(path, svgDocument(title, name), 'utf8');
  console.log(path);
}
