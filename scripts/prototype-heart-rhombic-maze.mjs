import { writeFile } from 'node:fs/promises';
import { createPolarRandom } from '../src/polar-maze.js';

const TAU = 2 * Math.PI, SCALE = 212;
const SEGMENTS = [
  [{ x: 0, y: -.40 }, { x: .12, y: -.60 }, { x: .24, y: -.68 }, { x: .45, y: -.68 }],
  [{ x: .45, y: -.68 }, { x: .76, y: -.69 }, { x: .99, y: -.55 }, { x: .96, y: -.30 }],
  [{ x: .96, y: -.30 }, { x: .97, y: -.02 }, { x: .80, y: .30 }, { x: .55, y: .48 }],
  [{ x: .55, y: .48 }, { x: .34, y: .67 }, { x: .12, y: .83 }, { x: 0, y: .86 }],
  [{ x: 0, y: .86 }, { x: -.12, y: .83 }, { x: -.34, y: .67 }, { x: -.55, y: .48 }],
  [{ x: -.55, y: .48 }, { x: -.80, y: .30 }, { x: -.97, y: -.02 }, { x: -.96, y: -.30 }],
  [{ x: -.96, y: -.30 }, { x: -.99, y: -.55 }, { x: -.76, y: -.69 }, { x: -.45, y: -.68 }],
  [{ x: -.45, y: -.68 }, { x: -.24, y: -.68 }, { x: -.12, y: -.60 }, { x: 0, y: -.40 }],
];
const bezier = (segment, t) => { const [a, b, c, d] = segment, s = 1 - t; return {
  x: s ** 3 * a.x + 3 * s ** 2 * t * b.x + 3 * s * t ** 2 * c.x + t ** 3 * d.x,
  y: s ** 3 * a.y + 3 * s ** 2 * t * b.y + 3 * s * t ** 2 * c.y + t ** 3 * d.y,
}; };
const outline = Array.from({ length: 2048 }, (_, i) => bezier(SEGMENTS[Math.floor(i / 256)], (i % 256) / 256));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function inside(point) { let yes = false; for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
  const a = outline[i], b = outline[j]; if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) yes = !yes;
} return yes; }
function linePoints(map, a, b, bulge = .009, asymmetry = 0, steps = 18) {
  const first = map(a.x, a.y), last = map(b.x, b.y), dx = last.x - first.x, dy = last.y - first.y, length = Math.hypot(dx, dy);
  const nx = -dy / length, ny = dx / length;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, point = map(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    const offset = bulge * Math.sin(Math.PI * t) + asymmetry * Math.sin(2 * Math.PI * t);
    return { x: point.x + nx * offset, y: point.y + ny * offset };
  });
}
const length = points => points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0);
function subpath(points, from, to) {
  const result = []; let passed = 0;
  for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], d = distance(a, b), end = passed + d;
    if (end >= from && passed <= to && d > 0) { const at = n => ({ x: a.x + (b.x - a.x) * n, y: a.y + (b.y - a.y) * n });
      const p0 = at(Math.max(0, (from - passed) / d)), p1 = at(Math.min(1, (to - passed) / d));
      if (!result.length || distance(result.at(-1), p0) > 1e-8) result.push(p0); if (distance(result.at(-1), p1) > 1e-8) result.push(p1);
    } passed = end;
  } return result;
}
function makeMaze(seed, pitch, angleDegrees, warp) {
  const random = createPolarRandom(seed), a = { x: pitch, y: 0 }, theta = angleDegrees * Math.PI / 180;
  const b = { x: pitch * Math.cos(theta), y: pitch * Math.sin(theta) }, phase1 = random() * TAU, phase2 = random() * TAU;
  const map = (x, y) => ({ x: x + warp * Math.sin(2.4 * y + phase1) + warp * .12 * Math.sin(5.2 * y + phase2),
    y: y + warp * .88 * Math.sin(2.2 * x + phase2) + warp * .11 * Math.sin(5.0 * x + phase1) });
  const cells = new Map(), nodes = [];
  for (let i = -14; i <= 14; i++) for (let j = -12; j <= 12; j++) {
    const center = map(i * a.x + j * b.x, i * a.y + j * b.y);
    if (!inside(center)) continue;
    const node = { id: nodes.length, i, j, center }; nodes.push(node); cells.set(`${i},${j}`, node);
  }
  const edges = [];
  for (const node of nodes) for (const [di, dj, side] of [[1, 0, 'a'], [0, 1, 'b']]) {
    const next = cells.get(`${node.i + di},${node.j + dj}`); if (!next) continue;
    const p0 = { x: node.i * a.x + node.j * b.x, y: node.i * a.y + node.j * b.y };
    const p1 = { x: next.i * a.x + next.j * b.x, y: next.i * a.y + next.j * b.y };
    const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
    const tangent = side === 'a' ? b : a;
    const key = node.i * 127 + node.j * 311 + (side === 'a' ? 43 : 89) + seed * 17;
    const phase = Math.sin(key * 12.9898);
    const bulge = .0075 + (phase + 1) * .00225;
    const asymmetry = Math.sin(key * 78.233) * .0018;
    const pts = linePoints(map, { x: mid.x - tangent.x / 2, y: mid.y - tangent.y / 2 },
      { x: mid.x + tangent.x / 2, y: mid.y + tangent.y / 2 }, bulge, asymmetry);
    if (!pts.every(inside)) continue;
    edges.push({ id: edges.length, a: node.id, b: next.id, points: pts, length: length(pts) });
  }
  const links = nodes.map(() => []); for (const edge of edges) { links[edge.a].push({ id: edge.b, edge }); links[edge.b].push({ id: edge.a, edge }); }
  const opened = [], degree = nodes.map(() => 0), visited = new Set(), root = Math.floor(random() * nodes.length), stack = [root]; visited.add(root);
  while (stack.length) { const current = stack.at(-1), options = links[current].filter(link => !visited.has(link.id));
    if (!options.length) { stack.pop(); continue; } const choice = options[Math.floor(random() * options.length)];
    visited.add(choice.id); stack.push(choice.id); opened.push(choice.edge); degree[current]++; degree[choice.id]++;
  }
  if (visited.size !== nodes.length) return null;
  const openedIds = new Set(opened.map(edge => edge.id));
  for (const edge of [...edges].sort(() => random() - .5)) if (!openedIds.has(edge.id) && opened.length < nodes.length + 2 && degree[edge.a] < 4 && degree[edge.b] < 4) {
    opened.push(edge); openedIds.add(edge.id); degree[edge.a]++; degree[edge.b]++;
  }
  const boundaryDistance = point => Math.min(...outline.map((p, i) => { const q = outline[(i + 1) % outline.length], dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, ((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy)));
    return distance(point, { x: p.x + dx * t, y: p.y + dy * t }); }));
  const leaves = nodes.filter(node => degree[node.id] === 1 && boundaryDistance(node.center) < .23);
  let pair = null, separation = 0; for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const d = distance(leaves[i].center, leaves[j].center); if (d > separation) { separation = d; pair = [leaves[i], leaves[j]]; }
  }
  return { seed, pitch, angleDegrees, warp, a, b, map, nodes, edges, opened, pair };
}
function path(points, x0, y0) { return points.map((p, i) => `${i ? 'L' : 'M'}${(x0 + 250 + p.x * SCALE).toFixed(2)},${(y0 + 250 + p.y * SCALE).toFixed(2)}`).join(''); }
function render(seed, spec, index) {
  const maze = makeMaze(seed, spec.pitch, spec.angleDegrees, spec.warp); if (!maze) return '<text x="15" y="20">disconnected</text>';
  const x0 = 12 + index % 2 * 520, y0 = 12 + Math.floor(index / 2) * 520, opened = new Set(maze.opened.map(edge => edge.id)); let out = '';
  out += `<rect x="${x0}" y="${y0}" width="508" height="508" rx="10" class="card"/>`;
  out += `<text x="${x0 + 254}" y="${y0 + 20}" text-anchor="middle" class="title">Curvilinear rhombic maze · ${spec.angleDegrees}° · ${maze.nodes.length} regions · ${maze.opened.length - maze.nodes.length + 1} loops</text>`;
  const portals = maze.pair?.map(node => outline.reduce((best, p) => distance(p, node.center) < distance(best, node.center) ? p : best, outline[0])) ?? [];
  let run = []; for (const p of [...outline, outline[0]]) { if (portals.some(q => distance(p, q) < .075)) { if (run.length > 1) out += `<path d="${path(run, x0, y0)}" class="rim"/>`; run = []; } else run.push(p); }
  if (run.length > 1) out += `<path d="${path(run, x0, y0)}" class="rim"/>`;
  for (const edge of maze.edges) {
    let parts = [edge.points];
    if (opened.has(edge.id)) {
      const gap = Math.min(.15, edge.length), remainder = edge.length - gap;
      if (remainder < .01) parts = [];
      else { const start = remainder / 2;
        parts = [subpath(edge.points, 0, start), subpath(edge.points, start + gap, edge.length)].filter(part => part.length > 1 && length(part) > .006); }
    }
    for (const part of parts) out += `<path d="${path(part, x0, y0)}" class="wall"/>`;
  }
  if (maze.pair) { const graph = maze.nodes.map(() => []); for (const edge of maze.opened) { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); }
    const parent = new Map([[maze.pair[0].id, null]]), queue = [maze.pair[0].id];
    for (let k = 0; k < queue.length && !parent.has(maze.pair[1].id); k++) for (const v of graph[queue[k]]) if (!parent.has(v)) { parent.set(v, queue[k]); queue.push(v); }
    const route = []; for (let at = maze.pair[1].id; at !== null; at = parent.get(at)) route.push(maze.nodes[at].center); route.reverse();
    if (index === 0) out += `<path d="${path(route, x0, y0)}" class="route"/>`;
    for (const [i, p] of portals.entries()) { const x = x0 + 250 + p.x * SCALE, y = y0 + 250 + p.y * SCALE;
      out += `<circle cx="${x}" cy="${y}" r="4" class="${i ? 'exit' : 'start'}"/><text x="${x}" y="${y - 9}" class="portal" text-anchor="middle">${i ? 'EXIT' : 'START'}</text>`; }
  }
  return out;
}

// The center-to-center edge length is slightly longer than the passage width;
// the acute angle makes the physical altitude of both corridor families .15u.
const specs = Array.from({ length: 4 }, () => ({ pitch: .21, angleDegrees: 45, warp: 0 }));
const seeds = [0, 7, 11, 17];
const panels = specs.map((spec, i) => render(seeds[i], spec, i));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="1050" viewBox="0 0 1050 1050"><style>.card{fill:#fffdf7;stroke:#ddd2c0;stroke-width:1}.title{font:12px system-ui;fill:#40362d}.wall{fill:none;stroke:#4b4034;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302820;stroke-width:3.3;stroke-linecap:round;stroke-linejoin:round}.start{fill:#467857;stroke:white;stroke-width:1.4}.exit{fill:#a1474f;stroke:white;stroke-width:1.4}.portal{font:10px system-ui;fill:#594637}.route{fill:none;stroke:#bc7147;stroke-width:2;opacity:.65;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e7dfcf"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-rhombic-prototype.svg', svg);
console.log(JSON.stringify(specs.map((spec, i) => { const maze = makeMaze(seeds[i], spec.pitch, spec.angleDegrees, spec.warp); return { ...spec, seed: seeds[i], regions: maze?.nodes.length,
  walls: maze?.edges.length, openings: maze?.opened.length, loops: maze ? maze.opened.length - maze.nodes.length + 1 : null }; }), null, 2));
