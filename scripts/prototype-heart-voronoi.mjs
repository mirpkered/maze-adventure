import { writeFile } from 'node:fs/promises';
import { heartBoundaryPoint } from '../src/heart-maze.js';
import { createPolarRandom } from '../src/polar-maze.js';

const PI2 = Math.PI * 2, VIEW = 1.16, SIZE = 480, SCALE = SIZE / (2 * VIEW);
const boundary = Array.from({ length: 2048 }, (_, i) => heartBoundaryPoint(PI2 * i / 2048));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function inside(p) {
  let inside = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const a = boundary[i], b = boundary[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function nearest(p) {
  let best = Infinity;
  for (let i = 0; i < boundary.length; i++) {
    const a = boundary[i], b = boundary[(i + 1) % boundary.length], dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, distance(p, { x: a.x + dx * t, y: a.y + dy * t }));
  }
  return best;
}
function createSites(seed, spacing) {
  const random = createPolarRandom(seed), rotation = (random() - 0.5) * 0.10;
  const c = Math.cos(rotation), s = Math.sin(rotation), sites = [];
  for (let r = -5; r <= 5; r++) for (let q = -7; q <= 7; q++) {
    const x = spacing * (q + r / 2), y = spacing * Math.sqrt(3) / 2 * r;
    const p = { x: x * c - y * s + (random() - 0.5) * 0.012, y: x * s + y * c + (random() - 0.5) * 0.012 };
    if (inside(p) && nearest(p) > 0.045) sites.push({ ...p, id: sites.length });
  }
  return sites;
}
function voronoiEdge(a, b, sites) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v = { x: -dy / length, y: dx / length };
  let lo = -2, hi = 2;
  for (const c of sites) {
    if (c.id === a.id || c.id === b.id) continue;
    // Points on the a/b perpendicular bisector are no farther from a than c.
    const constant = (c.x * c.x + c.y * c.y - a.x * a.x - a.y * a.y) / 2
      - (mid.x * (c.x - a.x) + mid.y * (c.y - a.y));
    const coef = v.x * (c.x - a.x) + v.y * (c.y - a.y);
    if (Math.abs(coef) < 1e-12) { if (constant < 0) return null; continue; }
    const limit = constant / coef;
    if (coef > 0) hi = Math.min(hi, limit); else lo = Math.max(lo, limit);
    if (hi <= lo) return null;
  }
  const start = { x: mid.x + v.x * lo, y: mid.y + v.y * lo }, end = { x: mid.x + v.x * hi, y: mid.y + v.y * hi };
  const breaks = [0, 1];
  for (let index = 0; index < boundary.length; index++) {
    const c = boundary[index], d = boundary[(index + 1) % boundary.length], ex = end.x - start.x, ey = end.y - start.y, fx = d.x - c.x, fy = d.y - c.y;
    const denominator = ex * fy - ey * fx;
    if (Math.abs(denominator) < 1e-12) continue;
    const cx = c.x - start.x, cy = c.y - start.y;
    const t = (cx * fy - cy * fx) / denominator, u = (cx * ey - cy * ex) / denominator;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) breaks.push(t);
  }
  breaks.sort((x, y) => x - y);
  const pieces = [];
  for (let index = 1; index < breaks.length; index++) {
    const lo = breaks[index - 1], hi = breaks[index], mid = (lo + hi) / 2;
    if (hi - lo < 1e-7 || !inside({ x: start.x + (end.x - start.x) * mid, y: start.y + (end.y - start.y) * mid })) continue;
    pieces.push([{ x: start.x + (end.x - start.x) * lo, y: start.y + (end.y - start.y) * lo },
      { x: start.x + (end.x - start.x) * hi, y: start.y + (end.y - start.y) * hi }]);
  }
  return pieces.filter(piece => polyLength(piece) > 0.03);
}
function polyLength(points) { return points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0); }
const svgPoint = p => ({ x: (p.x + VIEW) * SCALE, y: (p.y + VIEW) * SCALE });
const path = points => points.map((p, i) => { p = svgPoint(p); return `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('');

function topology(sites, edges, seed) {
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const eligible = edges.filter(edge => edge.length >= 0.16), parent = sites.map((_, i) => i), degree = sites.map(() => 0);
  const find = id => parent[id] === id ? id : (parent[id] = find(parent[id]));
  const order = [...eligible].sort(() => random() - 0.5), opened = [];
  for (const edge of order) if (find(edge.a) !== find(edge.b)) { parent[find(edge.a)] = find(edge.b); opened.push(edge); degree[edge.a]++; degree[edge.b]++; }
  if (opened.length !== sites.length - 1) return null;
  for (const edge of order) if (!opened.includes(edge) && opened.length < sites.length + 1 && degree[edge.a] < 3 && degree[edge.b] < 3) {
    opened.push(edge); degree[edge.a]++; degree[edge.b]++;
  }
  const leaves = sites.map((site, id) => ({ site, id, boundary: nearest(site) })).filter(item => degree[item.id] === 1 && item.boundary < 0.21);
  let endpoints = null, farthest = 0;
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) if (distance(leaves[i].site, leaves[j].site) > farthest) {
    farthest = distance(leaves[i].site, leaves[j].site); endpoints = [leaves[i].id, leaves[j].id];
  }
  return { opened, degree, endpoints };
}

const profileStats = [];
let sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="960" viewBox="0 0 1440 960"><rect width="1440" height="960" fill="#fbf7eb"/><style>text{font:20px sans-serif;fill:#382f27}.wall{fill:none;stroke:#54473d;stroke-width:2.5;stroke-linecap:round}.rim{fill:none;stroke:#302820;stroke-width:3.2}.door{stroke:#c65e47;stroke-width:3}</style>`;
for (const [profileIndex, spacing] of [0.29, 0.31, 0.33].entries()) {
  const sites = createSites(23, spacing), edges = [];
  for (let a = 0; a < sites.length; a++) for (let b = a + 1; b < sites.length; b++) {
    const pieces = voronoiEdge(sites[a], sites[b], sites) ?? [];
    for (const points of pieces) if (polyLength(points) > 0.03) edges.push({ a, b, points, length: polyLength(points) });
  }
  const offsetX = profileIndex * 480;
  const bpath = boundary.map((p, i) => { p = svgPoint(p); return `${i ? 'L' : 'M'}${(p.x + offsetX).toFixed(2)},${p.y.toFixed(2)}`; }).join('') + 'Z';
  const mazeTopology = topology(sites, edges, 810 + profileIndex);
  sheet += `<text x="${offsetX + 240}" y="28" text-anchor="middle">Voronoi maze, site spacing ${spacing.toFixed(2)} · ${sites.length} cells · ${mazeTopology ? mazeTopology.opened.length : 'no connected graph'}</text><path d="${bpath}" class="rim"/>`;
  for (const edge of edges) {
    const opened = mazeTopology?.opened.includes(edge) ?? false;
    if (opened && edge.length > 0.18) {
      const t0 = (edge.length - 0.15) / (2 * edge.length), t1 = 1 - t0, [a, b] = edge.points;
      const p0 = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
      const p1 = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
      for (const points of [[a, p0], [p1, b]]) {
        const d = path(points).replaceAll(/([ML])(-?[\d.]+),(-?[\d.]+)/g, (_, cmd, x, y) => `${cmd}${(+x + offsetX).toFixed(2)},${y}`);
        sheet += `<path d="${d}" class="wall"/>`;
      }
    } else {
      const d = path(edge.points).replaceAll(/([ML])(-?[\d.]+),(-?[\d.]+)/g, (_, cmd, x, y) => `${cmd}${(+x + offsetX).toFixed(2)},${y}`);
      sheet += `<path d="${d}" class="wall"/>`;
    }
  }
  for (const [index, site] of sites.entries()) { const p = svgPoint(site); sheet += `<circle cx="${p.x + offsetX}" cy="${p.y}" r="2" fill="#ab6b40"/>`; }
  if (mazeTopology?.endpoints) for (const [index, id] of mazeTopology.endpoints.entries()) {
    const boundaryPoint = boundary.reduce((best, p) => distance(p, sites[id]) < distance(best, sites[id]) ? p : best, boundary[0]);
    const p = svgPoint(boundaryPoint); sheet += `<text x="${p.x + offsetX}" y="${p.y + (index ? 16 : -6)}" class="door" text-anchor="middle">${index ? 'EXIT' : 'START'}</text>`;
  }
  const passages = edges.filter(edge => edge.length >= 0.16);
  const graph = sites.map(() => []);
  for (const edge of passages) { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); }
  const reached = new Set([graph.findIndex(row => row.length)]), queue = [...reached];
  for (let i = 0; i < queue.length; i++) for (const next of graph[queue[i]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  profileStats.push({ spacing, sites: sites.length, edges: edges.length, openableEdges: passages.length, connected: reached.size === sites.length,
    wallLengths: edges.map(e => e.length).sort((a, b) => a - b), minEdge: Math.min(...edges.map(e => e.length)) });
}
sheet += '</svg>';
await writeFile('docs/assets/heart-phase6b-voronoi-profile.svg', sheet);
console.log(JSON.stringify(profileStats.map(({ spacing, sites, edges, openableEdges, connected, minEdge, wallLengths }) => ({ spacing, sites, edges, openableEdges, connected, minEdge, p10: wallLengths[Math.floor(wallLengths.length * 0.1)], median: wallLengths[wallLengths.length >> 1], p90: wallLengths[Math.floor(wallLengths.length * 0.9)] })), null, 2));
