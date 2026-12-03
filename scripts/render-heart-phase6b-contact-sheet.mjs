import { mkdir, writeFile } from 'node:fs/promises';
import { createHeartMaze, heartPointToSvg, getHeartSolutionPolyline } from '../src/heart-maze.js';
import { createHeartMaze as createPhase6Heart, heartPointToSvg as phase6PointToSvg,
  getHeartSolutionPolyline as getPhase6Solution } from '../src/heart-maze-phase6.js';
import { getMazeGridGeometry } from '../src/coordinates.js';
import { getWallSegments } from '../src/maze.js';
import { getShape } from '../src/shapes.js';

const columns = 4, cell = 300, padding = 14, width = columns * cell + padding;
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
function path(points, mapper) {
  return points.map((point, index) => { const p = mapper(point, 400); return `${index ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('');
}
const tiles = [];
function addTile(title, maze, mapper, routePoints = null, kind = 'uniform') {
  const index = tiles.length, x = padding + index % columns * cell, y = padding + Math.floor(index / columns) * cell;
  const transform = 'translate(20,35) scale(.65)';
  const silhouette = kind === 'uniform'
    ? `<path d="${maze.geometry.boundaryPolygon.map((point, id) => { const p = mapper(point); return `${id ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('')}Z" class="silhouette"/>`
    : '';
  const walls = [...maze.geometry.svgBoundaryPaths.map(d => `<path d="${d}" class="boundary"/>`),
    ...maze.geometry.svgWallPaths.map(d => `<path d="${d}" class="walls"/>`)].join('');
  const route = routePoints ? `<path d="${path(routePoints, mapper)}" class="route"/>` : '';
  const quality = maze.quality ?? {};
  const note = kind === 'uniform'
    ? `${maze.nodes.length} regions · ${quality.meaningfulDecisions ?? 0} decisions · ${quality.cycleRank ?? 0} loops · ${quality.solutionLength?.toFixed(2) ?? '—'} u · ${quality.minimumOrdinaryCorridorWidth?.toFixed(3) ?? '—'}–${quality.maximumOrdinaryCorridorWidth?.toFixed(3) ?? '—'} u`
    : `${maze.nodes.length} regions · ${quality.meaningfulDecisions ?? 0} decisions · ${quality.solutionLength?.toFixed(2) ?? '—'} u`;
  tiles.push(`<g transform="translate(${x},${y})"><rect width="${cell-padding}" height="${cell-padding}" rx="8" fill="#fffdf7"/><text x="12" y="22" class="title">${escape(title)}</text><g transform="${transform}">${silhouette}${walls}${route}<circle cx="${mapper(maze.start).x}" cy="${mapper(maze.start).y}" r="4" class="start"/><circle cx="${mapper(maze.exit.position).x}" cy="${mapper(maze.exit.position).y}" r="4" class="exit"/></g><text x="12" y="${cell-18}" class="meta">${escape(note)}</text></g>`);
}

const old = createPhase6Heart({ seed: 0 });
addTile('Phase 6 · scaled contours · seed 0', old, phase6PointToSvg, getPhase6Solution(old), 'legacy');

const fallbackRandom = (() => { let state = 911; return () => ((state = state * 48271 % 2147483647) / 2147483647); })();
const fallback = getShape('heart').fallbackGenerator(fallbackRandom, 71, 'chosen');
const gridGeometry = getMazeGridGeometry(fallback.width, fallback.height, 400, 28);
const gridWalls = getWallSegments(fallback).map(segment => {
  const x = gridGeometry.x + segment.x * gridGeometry.cellSize, y = gridGeometry.y + segment.y * gridGeometry.cellSize;
  const endX = x + (segment.orientation === 'horizontal' ? gridGeometry.cellSize : 0);
  const endY = y + (segment.orientation === 'vertical' ? gridGeometry.cellSize : 0);
  return `M${x.toFixed(2)},${y.toFixed(2)}L${endX.toFixed(2)},${endY.toFixed(2)}`;
}).join('');
const gridIndex = tiles.length, gridX = padding + gridIndex % columns * cell, gridY = padding + Math.floor(gridIndex / columns) * cell;
tiles.push(`<g transform="translate(${gridX},${gridY})"><rect width="${cell-padding}" height="${cell-padding}" rx="8" fill="#fffdf7"/><text x="12" y="22" class="title">Recoverable grid Heart</text><g transform="translate(20,35) scale(.65)"><path d="${gridWalls}" class="walls"/></g><text x="12" y="${cell-18}" class="meta">Masked-grid fallback · unchanged</text></g>`);

for (let seed = 0; seed < 20; seed++) {
  const maze = createHeartMaze({ seed });
  addTile(`Phase 6B · uniform width · seed ${seed}`, maze, heartPointToSvg, getHeartSolutionPolyline(maze), 'uniform');
}
const height = Math.ceil(tiles.length / columns) * cell + padding;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>.title{font:600 12px system-ui;fill:#44392d}.meta{font:10px system-ui;fill:#62584b}.walls{fill:none;stroke:#493e32;stroke-width:2.15;stroke-linecap:round;stroke-linejoin:round}.boundary{fill:none;stroke:#483b2e;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}.silhouette{fill:#f6f0e5;stroke:none}.route{fill:none;stroke:#9a5d35;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;opacity:.78}.start{fill:#50785e;stroke:white;stroke-width:1.5}.exit{fill:#a24f57;stroke:white;stroke-width:1.5}</style><rect width="100%" height="100%" fill="#e8dfce"/>${tiles.join('')}</svg>`;
const target = new URL('../docs/assets/heart-phase6b-uniform-width-contact-sheet.svg', import.meta.url);
await mkdir(new URL('../docs/assets/', import.meta.url), { recursive: true });
await writeFile(target, svg);
console.log(JSON.stringify({ path: target.pathname, tiles: tiles.length, selectedProfileSeeds: 20, height }, null, 2));
