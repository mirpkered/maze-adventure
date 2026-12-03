import { mkdir, writeFile } from 'node:fs/promises';
import { createHeartMaze, heartPointToSvg, getHeartSolutionPolyline } from '../src/heart-maze.js';
import { getMazeGridGeometry } from '../src/coordinates.js';
import { getWallSegments } from '../src/maze.js';
import { getShape } from '../src/shapes.js';

const seeds = process.argv.slice(2).map(Number).filter(Number.isInteger);
const selectedSeeds = seeds.length ? seeds : [0, 1, 2, 3, 4];
const width = 1200, cell = 400, padding = 16, colors = { paper: '#fffdf7', ink: '#39342b', route: '#8b542d', line: '#8a775e' };
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
function curvePath(points, mapper = heartPointToSvg) {
  return points.map((point, index) => { const p = mapper(point, 400); return `${index ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('');
}
const tiles = [];
let fallbackRandomState = 72;
const fallback = getShape('heart').fallbackGenerator(() => {
  fallbackRandomState = fallbackRandomState * 48271 % 2147483647;
  return fallbackRandomState / 2147483647;
}, 71, 'chosen');
const geometry = getMazeGridGeometry(fallback.width, fallback.height, 400, 28);
const gridWalls = getWallSegments(fallback).map(segment => {
  const a = { x: geometry.x + segment.x * geometry.cellSize, y: geometry.y + segment.y * geometry.cellSize };
  const b = segment.orientation === 'horizontal'
    ? { x: a.x + geometry.cellSize, y: a.y }
    : { x: a.x, y: a.y + geometry.cellSize };
  return `M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}`;
}).join('');
tiles.push(`<g transform="translate(${padding},${padding})"><rect width="${cell-padding}" height="${cell-padding}" rx="8" fill="${colors.paper}"/><text x="14" y="24" class="title">Grid Heart fallback</text><g transform="translate(16,30) scale(.86)"><path d="${gridWalls}" class="walls"/></g></g>`);

for (const seed of selectedSeeds) {
  const maze = createHeartMaze({ seed }), x = (tiles.length % 3) * cell + padding, y = Math.floor(tiles.length / 3) * cell + padding;
  const route = curvePath(getHeartSolutionPolyline(maze));
  tiles.push(`<g transform="translate(${x},${y})"><rect width="${cell-padding}" height="${cell-padding}" rx="8" fill="${colors.paper}"/><text x="14" y="24" class="title">Shape-conforming · seed ${seed} · ${escape(maze.layoutFingerprint)}</text><g transform="translate(16,30) scale(.86)">${maze.geometry.svgBoundaryPaths.map(d => `<path d="${d}" class="boundary"/>`).join('')}${maze.geometry.svgWallPaths.map(d => `<path d="${d}" class="walls"/>`).join('')}<path d="${route}" class="route"/><circle cx="${heartPointToSvg(maze.start).x}" cy="${heartPointToSvg(maze.start).y}" r="4" class="start"/><circle cx="${heartPointToSvg(maze.exit.position).x}" cy="${heartPointToSvg(maze.exit.position).y}" r="4" class="exit"/></g><text x="14" y="382" class="meta">${maze.quality.meaningfulDecisions} decisions · ${maze.quality.solutionLength.toFixed(2)} world units · ${maze.quality.optionalBranches} branches</text></g>`);
}
const height = Math.ceil(tiles.length / 3) * cell + padding;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>.title{font:600 13px system-ui;fill:#44392d}.meta{font:11px system-ui;fill:#62584b}.walls{fill:none;stroke:${colors.ink};stroke-width:2.15;stroke-linecap:round;stroke-linejoin:round}.boundary{fill:none;stroke:#483b2e;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}.route{fill:none;stroke:${colors.route};stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;opacity:.75}.start{fill:#50785e;stroke:white;stroke-width:1.5}.exit{fill:#a24f57;stroke:white;stroke-width:1.5}</style><rect width="100%" height="100%" fill="#e8dfce"/>${tiles.join('')}</svg>`;
const target = new URL('../docs/assets/heart-phase6-contact-sheet.svg', import.meta.url);
await mkdir(new URL('../docs/assets/', import.meta.url), { recursive: true });
await writeFile(target, svg);
console.log(JSON.stringify({ path: target.pathname, seeds: selectedSeeds, tiles: tiles.length, height }, null, 2));
