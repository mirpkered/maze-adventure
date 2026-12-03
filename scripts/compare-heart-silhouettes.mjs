import { mkdir, writeFile } from 'node:fs/promises';
import { heartBoundaryPoint as currentHeartBoundaryPoint } from '../src/heart-maze-uniform.js';
import { heartBoundaryPoint as phase6HeartBoundaryPoint } from '../src/heart-maze-phase6.js';

const profiles = [
  { name: 'Phase 6 · original', point: phase6HeartBoundaryPoint },
  { name: 'Phase 6B · selected', point: t => currentHeartBoundaryPoint(t, 0.946) },
  { name: 'Candidate · narrower', point: t => currentHeartBoundaryPoint(t, 0.90) },
  { name: 'Candidate · narrowest', point: t => currentHeartBoundaryPoint(t, 0.86) },
];
const panelWidth = 330, panelHeight = 440, width = panelWidth * profiles.length, height = panelHeight;
const map = (point, index, centerY) => ({ x: 165 + point.x * 140 + index * panelWidth, y: 218 + (point.y - centerY) * 140 });
const tiles = profiles.map((profile, index) => {
  const points = Array.from({ length: 720 }, (_, i) => profile.point(Math.PI * 2 * i / 720));
  const minX = Math.min(...points.map(point => point.x)), maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y)), maxY = Math.max(...points.map(point => point.y));
  const centerY = (minY + maxY) / 2;
  const path = points.map((point, i) => { const p = map(point, index, centerY); return `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('') + 'Z';
  const ratio = ((maxX - minX) / (maxY - minY)).toFixed(2);
  const notchDepth = profile.point(0).y - minY;
  return `<g><rect width="${panelWidth - 8}" height="${panelHeight - 8}" x="4" y="4" rx="10" transform="translate(${index * panelWidth},0)" fill="#fffdf8"/><text x="${index * panelWidth + 18}" y="34" class="title">${profile.name}</text><text x="${index * panelWidth + 18}" y="56" class="meta">width ÷ height ${ratio} · notch depth ${notchDepth.toFixed(2)} u</text><path d="${path}" class="heart"/><path d="M${index * panelWidth + 18} 386H${index * panelWidth + 292}" class="rule"/><text x="${index * panelWidth + 18}" y="410" class="meta">width ${((maxX - minX)).toFixed(2)} u · height ${(maxY - minY).toFixed(2)} u</text></g>`;
}).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>.title{font:600 17px system-ui;fill:#44392d}.meta{font:12px system-ui;fill:#6b6254}.heart{fill:#f8f2e8;stroke:#493e32;stroke-width:3;stroke-linejoin:round}.rule{stroke:#ddd3c2;stroke-width:1}</style><rect width="100%" height="100%" fill="#e8dfce"/>${tiles}</svg>`;
const target = new URL('../docs/assets/heart-phase6b-silhouette-comparison.svg', import.meta.url);
await mkdir(new URL('../docs/assets/', import.meta.url), { recursive: true });
await writeFile(target, svg);
console.log(JSON.stringify({ path: target.pathname, profiles }, null, 2));
