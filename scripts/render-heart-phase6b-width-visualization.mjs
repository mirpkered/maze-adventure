import { mkdir, writeFile } from 'node:fs/promises';
import { createHeartMaze, heartPointToSvg } from '../src/heart-maze.js';
import { measureRenderedCorridorWidths } from './heart-collision-reference.mjs';

const seed = Number(process.argv[2] ?? 0);
if (!Number.isInteger(seed)) throw new TypeError('Provide an integer Heart seed.');
const maze = createHeartMaze({ seed });
const sections = measureRenderedCorridorWidths(maze);
const scale = 470 / 400;
const mapped = point => heartPointToSvg(point, 400);
const widthLine = section => {
  const from = mapped({ x: section.point.x - section.normal.x * section.right, y: section.point.y - section.normal.y * section.right });
  const to = mapped({ x: section.point.x + section.normal.x * section.left, y: section.point.y + section.normal.y * section.left });
  const status = section.junction ? 'junction'
    : Math.abs(section.width - maze.geometry.corridorWidth) <= maze.geometry.corridorWidthTolerance ? 'ok' : 'bad';
  return `<line class="${status}" x1="${from.x.toFixed(2)}" y1="${from.y.toFixed(2)}" x2="${to.x.toFixed(2)}" y2="${to.y.toFixed(2)}"/>`;
};
const rows = sections.map((section, index) => `<text x="525" y="${72 + index * 27}" class="row">Edge ${section.edgeId}: ${section.width.toFixed(4)} u · ${section.usableCenterWidth.toFixed(4)} u legal travel · ${section.junction ? 'junction/transition' : 'ordinary'}</text>`).join('');
const heartPath = `${maze.geometry.boundaryPolygon.map((point, id) => { const p = mapped(point); return `${id ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('')}Z`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="540" viewBox="0 0 1040 540"><style>.title{font:700 18px system-ui;fill:#44392d}.small{font:12px system-ui;fill:#62584b}.row{font:12px ui-monospace,monospace;fill:#493e32}.heart{fill:#f6f0e5;stroke:none}.wall{fill:none;stroke:#493e32;stroke-width:2.15;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#483b2e;stroke-width:2.8;stroke-linecap:round}.ok{stroke:#27845c;stroke-width:2.4;stroke-linecap:round}.junction{stroke:#bb8d30;stroke-width:2.4;stroke-linecap:round}.bad{stroke:#ba493d;stroke-width:3;stroke-linecap:round}.start{fill:#50785e;stroke:white;stroke-width:2}.exit{fill:#a24f57;stroke:white;stroke-width:2}</style><rect width="100%" height="100%" fill="#e8dfce"/><text x="18" y="20" class="title">Heart uniform-width cross-sections · seed ${seed}</text><g transform="translate(18,43) scale(${scale})"><path d="${heartPath}" class="heart"/>${maze.geometry.svgBoundaryPaths.map(d => `<path d="${d}" class="rim"/>`).join('')}${maze.geometry.svgWallPaths.map(d => `<path d="${d}" class="wall"/>`).join('')}${sections.map(widthLine).join('')}<circle cx="${heartPointToSvg(maze.start).x}" cy="${heartPointToSvg(maze.start).y}" r="4" class="start"/><circle cx="${heartPointToSvg(maze.exit.position).x}" cy="${heartPointToSvg(maze.exit.position).y}" r="4" class="exit"/></g><text x="525" y="38" class="title">Target ${maze.geometry.corridorWidth.toFixed(3)} u ± ${maze.geometry.corridorWidthTolerance.toFixed(3)} u</text><text x="525" y="58" class="small">Green = ordinary width; gold = near junctions; red = outside tolerance.</text>${rows}</svg>`;
const target = new URL('../docs/assets/heart-phase6b-width-visualization.svg', import.meta.url);
await mkdir(new URL('../docs/assets/', import.meta.url), { recursive: true });
await writeFile(target, svg);
console.log(JSON.stringify({ path: target.pathname, seed, sections: sections.length,
  minimum: Math.min(...sections.map(section => section.width)), maximum: Math.max(...sections.map(section => section.width)),
  visibleWidthMean: sections.reduce((sum, section) => sum + section.visibleWidth, 0) / sections.length,
  usableCenterMean: sections.reduce((sum, section) => sum + section.usableCenterWidth, 0) / sections.length }, null, 2));
