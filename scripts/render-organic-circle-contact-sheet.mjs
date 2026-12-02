import { mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { organicWallGeometry } from '../src/organic-maze.js';
import { getShape } from '../src/shapes.js';

const args = new Map(process.argv.slice(2).map(value => {
  const [key, ...rest] = value.replace(/^--/, '').split('=');
  return [key, rest.join('=')];
}));
const firstSeed = Number(args.get('from') ?? 0);
const count = Number(args.get('count') ?? 20);
const columns = Number(args.get('columns') ?? 5);
const output = resolve(args.get('output') ?? 'docs/assets/ORGANIC_CIRCLE_CONTACT.svg');
let circle = getShape('circle');
let baselineFolder = null;
if (args.has('revision')) {
  const revision = args.get('revision');
  if (!/^[a-f0-9]{7,40}$/.test(revision)) throw new TypeError('Use a verified commit SHA for --revision.');
  baselineFolder = await mkdtemp(join(tmpdir(), 'maze-circle-comparison-'));
  const file = join(baselineFolder, 'organic.mjs');
  await writeFile(file, execFileSync('git', ['show', `${revision}:src/organic-maze.js`], { encoding: 'utf8' }));
  const module = await import(pathToFileURL(file));
  circle = { generator: (_random, seed) => module.createOrganicCircleMaze({ seed }) };
}
if (!circle) throw new Error('The public Circle shape is not registered.');
if (!Number.isSafeInteger(firstSeed) || !Number.isSafeInteger(count) || count < 1 || count > 100 || !Number.isSafeInteger(columns) || columns < 1) {
  throw new RangeError('Use integer --from, --count (1–100), and --columns values.');
}

const cellWidth = 184, cellHeight = 218, mazeSize = 164, rows = Math.ceil(count / columns);
const colors = { paper: '#f5efdf', ink: '#384238', accent: '#a7813d', muted: '#68705c' };
const tiles = [];
for (let index = 0; index < count; index++) {
  const seed = firstSeed + index;
  const maze = circle.generator(Math.random, seed, 'chosen');
  const geometry = organicWallGeometry(maze);
  const graphEdgeCount = maze.graph.reduce((total, neighbors) => total + neighbors.length, 0) / 2;
  const x = (index % columns) * cellWidth, y = Math.floor(index / columns) * cellHeight;
  const paths = [
    ...geometry.boundaries.map(d => `<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="2.8" stroke-linecap="round"/>`),
    ...geometry.walls.map(d => `<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="2.15" stroke-linecap="round"/>`),
  ].join('');
  const player = geometry.start, exit = geometry.exit, entry = geometry.entrance;
  const tile = `<g transform="translate(${x},${y})"><rect x="5" y="5" width="${cellWidth - 10}" height="${cellHeight - 10}" rx="18" fill="#fcf8ed" stroke="#d2c7ae"/><svg x="10" y="12" width="${mazeSize}" height="${mazeSize}" viewBox="0 0 400 400">${paths}<circle cx="${player.x}" cy="${player.y}" r="4.1" fill="${colors.accent}"/><circle cx="${exit.x}" cy="${exit.y}" r="4.3" fill="#b77f52"/><circle cx="${entry.x}" cy="${entry.y}" r="2.5" fill="${colors.accent}"/></svg><text x="${cellWidth / 2}" y="190" text-anchor="middle" fill="${colors.ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="700">SEED ${seed}</text><text x="${cellWidth / 2}" y="207" text-anchor="middle" fill="${colors.muted}" font-family="system-ui, sans-serif" font-size="10">${maze.graph.length} nodes · ${graphEdgeCount} edges · ${maze.quality.meaningfulDecisions} choices</text></g>`;
  tiles.push(tile);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cellWidth * columns}" height="${cellHeight * rows + 42}" viewBox="0 0 ${cellWidth * columns} ${cellHeight * rows + 42}"><rect width="100%" height="100%" fill="${colors.paper}"/><text x="24" y="30" fill="${colors.ink}" font-family="Georgia, serif" font-size="20" font-weight="700">Organic Circle · production wall geometry</text><g transform="translate(0,42)">${tiles.join('')}</g></svg>`;
await mkdir(dirname(output), { recursive: true });
await writeFile(output, svg);
if (baselineFolder) {
  if (dirname(resolve(baselineFolder)) !== resolve(tmpdir())) throw new Error('Unexpected comparison directory');
  await rm(baselineFolder, { recursive: true });
}
console.log(`Rendered ${count} production geometry mazes (seeds ${firstSeed}–${firstSeed + count - 1}) to ${output}`);
