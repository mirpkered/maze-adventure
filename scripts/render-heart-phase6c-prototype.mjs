import { mkdir, writeFile } from 'node:fs/promises';
import { createHeartMaze as createPhase6C, heartPointToSvg as point6C, getHeartSolutionPolyline as solution6C } from '../src/heart-maze-structured.js';
import { createHeartMaze as createPhase6B, heartPointToSvg as point6B, getHeartSolutionPolyline as solution6B } from '../src/heart-maze-uniform.js';
import { createHeartMaze as createPhase6, heartPointToSvg as point6, getHeartSolutionPolyline as solution6 } from '../src/heart-maze-phase6.js';
import { createPolarCircleMaze, polarPointToSvg, polarWallGeometry, getPolarCircleSolutionPolyline } from '../src/polar-maze.js';

const columns = 4, panelWidth = 300, panelHeight = 285, pad = 12;
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function path(points, mapper) {
  return points.map((point, index) => { const p = mapper(point, 400); return `${index ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('');
}
const panels = [];

function addPanel(title, maze, mapper, route = null) {
  const index = panels.length, x = pad + index % columns * panelWidth, y = pad + Math.floor(index / columns) * panelHeight;
  const transform = `translate(${x + 30},${y + 34}) scale(.60)`;
  const walls = [
    ...(maze.geometry.svgBoundaryPaths ?? []).map(d => `<path d="${d}" class="rim"/>`),
    ...(maze.geometry.svgWallPaths ?? []).map(d => `<path d="${d}" class="wall"/>`),
  ].join('');
  const routeSvg = route ? `<path d="${path(route, mapper)}" class="route"/>` : '';
  const quality = maze.quality ?? {};
  const detail = `${maze.nodes?.length ?? '—'} regions · ${quality.meaningfulDecisions ?? '—'} decisions · ${quality.cycleRank ?? '—'} loops · ${(quality.solutionLength ?? 0).toFixed?.(2) ?? '—'} u`;
  const start = mapper(maze.start), finish = mapper(maze.exit.position);
  panels.push(`<g><rect x="${x}" y="${y}" width="${panelWidth - 4}" height="${panelHeight - 4}" rx="8" class="card"/><text x="${x + 12}" y="${y + 21}" class="title">${escape(title)}</text><g transform="${transform}">${walls}${routeSvg}<circle cx="${start.x}" cy="${start.y}" r="4" class="start"/><circle cx="${finish.x}" cy="${finish.y}" r="4" class="finish"/></g><text x="${x + 12}" y="${y + panelHeight - 15}" class="meta">${escape(detail)}</text></g>`);
}

for (let seed = 0; seed < 20; seed++) {
  const maze = createPhase6C({ seed });
  addPanel(`Phase 6C · seed ${seed} · ${maze.layoutFingerprint}`, maze, point6C,
    [0, 5, 10, 15].includes(seed) ? solution6C(maze) : null);
}
const circle = createPolarCircleMaze({ seed: 0 }), circleWalls = polarWallGeometry(circle);
addPanel('Accepted Circle · seed 0 (reference)', {
  nodes: circle.nodes, quality: circle.quality, start: circle.start, exit: circle.exit,
  geometry: { svgBoundaryPaths: circleWalls.boundaries, svgWallPaths: circleWalls.walls },
}, polarPointToSvg, getPolarCircleSolutionPolyline(circle));
const phase6 = createPhase6({ seed: 0 });
addPanel('Phase 6 · scaled-heart mesh · seed 0', phase6, point6, solution6(phase6));
const phase6b = createPhase6B({ seed: 0 });
addPanel('Phase 6B · tube scaffold · seed 0', phase6b, point6B, solution6B(phase6b));

const height = Math.ceil(panels.length / columns) * panelHeight + pad;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * panelWidth + pad}" height="${height}" viewBox="0 0 ${columns * panelWidth + pad} ${height}"><style>
  .card{fill:#fffdf7;stroke:#ded3c1;stroke-width:1}.title{font:600 11px system-ui;fill:#44392d}.meta{font:10px system-ui;fill:#62584b}
  .wall{fill:none;stroke:#493e32;stroke-width:2.15;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#483b2e;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}
  .route{fill:none;stroke:#a26135;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;opacity:.78}.start{fill:#50785e;stroke:white;stroke-width:1.5}.finish{fill:#a24f57;stroke:white;stroke-width:1.5}
 </style><rect width="100%" height="100%" fill="#e8dfce"/>${panels.join('')}</svg>`;
const target = new URL('../docs/assets/heart-phase6c-contact-sheet.svg', import.meta.url);
await mkdir(new URL('../docs/assets/', import.meta.url), { recursive: true });
await writeFile(target, svg);
console.log(JSON.stringify({ file: target.pathname, phase6cSeeds: 20, solvedExamples: [0, 5, 10, 15], comparisonSeeds: [0, 0, 0], height }, null, 2));
