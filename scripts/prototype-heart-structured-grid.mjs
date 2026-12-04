import { writeFile } from 'node:fs/promises';
import { createPolarRandom } from '../src/polar-maze.js';

const TAU = 2 * Math.PI;
const VIEW = 1.16;
const CARD = 500;
const SCALE = 212;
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
const bezier = (segment, t) => {
  const [a, b, c, d] = segment, s = 1 - t;
  return { x: s ** 3 * a.x + 3 * s ** 2 * t * b.x + 3 * s * t ** 2 * c.x + t ** 3 * d.x,
    y: s ** 3 * a.y + 3 * s ** 2 * t * b.y + 3 * s * t ** 2 * c.y + t ** 3 * d.y };
};
const outline = Array.from({ length: 2048 }, (_, i) => bezier(SEGMENTS[Math.floor(i / 256)], (i % 256) / 256));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function inside(point) {
  let yes = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) yes = !yes;
  }
  return yes;
}
function edgePoints(map, a, b, steps = 12) {
  return Array.from({ length: steps + 1 }, (_, i) => map(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps));
}
function polylineLength(points) { return points.slice(1).reduce((sum, p, i) => sum + dist(points[i], p), 0); }
function split(points, start, end) {
  const out = []; let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = dist(a, b), next = walked + length;
    if (next >= start && walked <= end && length > 0) {
      const p = t => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const p0 = p(Math.max(0, (start - walked) / length)), p1 = p(Math.min(1, (end - walked) / length));
      if (!out.length || dist(out.at(-1), p0) > 1e-7) out.push(p0);
      if (!out.length || dist(out.at(-1), p1) > 1e-7) out.push(p1);
    }
    walked = next;
  }
  return out;
}

function generate(seed, pitch, warp, mode = 'depth-first') {
  const random = createPolarRandom(seed), phaseX = random() * TAU, phaseY = random() * TAU;
  // A smooth near-isometric deformation curves the shared grid lines without
  // changing their topology or materially changing physical spacing.
  const map = (u, v) => ({
    x: u + warp * Math.sin(2.0 * v + phaseX) + warp * .12 * Math.sin(5.4 * v + phaseY),
    y: v + warp * .90 * Math.sin(2.2 * u + phaseY) + warp * .10 * Math.sin(5.0 * u + phaseX),
  });
  const cells = new Map(), nodes = [], edges = [];
  for (let row = -6; row <= 6; row++) for (let col = -8; col <= 8; col++) {
    const center = map(col * pitch, row * pitch);
    // Keep every lattice region intersecting the heart. Boundary cells are
    // naturally truncated by the true outer curve; there is no tube union.
    const corners = [map((col - .5) * pitch, (row - .5) * pitch), map((col + .5) * pitch, (row - .5) * pitch),
      map((col + .5) * pitch, (row + .5) * pitch), map((col - .5) * pitch, (row + .5) * pitch)];
    if (!inside(center) && !corners.some(inside)) continue;
    const node = { id: nodes.length, row, col, center, valid: inside(center) };
    cells.set(`${row},${col}`, node); if (node.valid) nodes.push(node);
  }
  const nodeIndex = new Map(nodes.map(node => [`${node.row},${node.col}`, node]));
  for (const node of nodes) for (const [dr, dc, kind] of [[0, 1, 'vertical'], [1, 0, 'horizontal']]) {
    const neighbor = nodeIndex.get(`${node.row + dr},${node.col + dc}`); if (!neighbor) continue;
    const a = kind === 'vertical' ? { x: (node.col + .5) * pitch, y: (node.row - .5) * pitch }
      : { x: (node.col - .5) * pitch, y: (node.row + .5) * pitch };
    const b = kind === 'vertical' ? { x: a.x, y: (node.row + .5) * pitch }
      : { x: (node.col + .5) * pitch, y: a.y };
    const points = edgePoints(map, a, b);
    if (!points.every(inside)) continue;
    edges.push({ id: edges.length, a: node.id, b: neighbor.id, kind, points, length: polylineLength(points) });
  }
  const links = nodes.map(() => []);
  for (const edge of edges) { links[edge.a].push({ node: edge.b, edge }); links[edge.b].push({ node: edge.a, edge }); }
  const opened = [], openedIds = new Set(), degree = nodes.map(() => 0);
  if (mode === 'depth-first') {
    const visited = new Set(), root = Math.floor(random() * nodes.length), stack = [root]; visited.add(root);
    while (stack.length) {
      const current = stack.at(-1), available = links[current].filter(link => !visited.has(link.node));
      if (!available.length) { stack.pop(); continue; }
      const chosen = available[Math.floor(random() * available.length)];
      visited.add(chosen.node); stack.push(chosen.node); opened.push(chosen.edge); openedIds.add(chosen.edge.id);
      degree[current]++; degree[chosen.node]++;
    }
    if (visited.size !== nodes.length) return null;
  } else {
    const parent = nodes.map((_, i) => i), find = id => parent[id] === id ? id : (parent[id] = find(parent[id]));
    const order = [...edges]; for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const edge of order) if (find(edge.a) !== find(edge.b)) { parent[find(edge.a)] = find(edge.b); opened.push(edge); openedIds.add(edge.id); degree[edge.a]++; degree[edge.b]++; }
  }
  if (opened.length !== nodes.length - 1) return null;
  const extraOrder = [...edges].sort(() => random() - .5);
  for (const edge of extraOrder) if (!openedIds.has(edge.id) && opened.length < nodes.length + 2 && degree[edge.a] < 4 && degree[edge.b] < 4) {
    opened.push(edge); degree[edge.a]++; degree[edge.b]++;
    openedIds.add(edge.id);
  }
  const boundaryDist = point => Math.min(...outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length], dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, ((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy)));
    return dist(point, { x: p.x + dx * t, y: p.y + dy * t });
  }));
  const leaves = nodes.filter(node => degree[node.id] === 1 && boundaryDist(node.center) < .22);
  let pair = null, separation = 0;
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const value = dist(leaves[i].center, leaves[j].center); if (value > separation) { separation = value; pair = [leaves[i], leaves[j]]; }
  }
  return { seed, pitch, warp, mode, map, cells, nodes, edges, opened, pair };
}

function data(points, ox, oy, close = false) {
  return points.map((p, i) => `${i ? 'L' : 'M'}${(ox + 250 + p.x * SCALE).toFixed(2)},${(oy + 250 + p.y * SCALE).toFixed(2)}`).join('') + (close ? 'Z' : '');
}
function panel(seed, spec, index) {
  const maze = generate(seed, spec.pitch, spec.warp, spec.mode);
  if (!maze) return `<text x="20" y="20">disconnected</text>`;
  const ox = 12 + index % 2 * 520, oy = 12 + Math.floor(index / 2) * 520;
  const opened = new Set(maze.opened.map(edge => edge.id)); let body = '';
  body += `<rect x="${ox}" y="${oy}" width="508" height="508" rx="10" class="card"/>`;
  body += `<text x="${ox + 254}" y="${oy + 20}" text-anchor="middle" class="title">${spec.mode} · pitch ${spec.pitch.toFixed(3)} · ${maze.nodes.length} regions · ${maze.opened.length - maze.nodes.length + 1} loops</text>`;
  const portals = maze.pair?.map(node => outline.reduce((best, p) => dist(p, node.center) < dist(best, node.center) ? p : best, outline[0])) ?? [];
  let run = [];
  for (const p of [...outline, outline[0]]) {
    if (portals.some(portal => dist(p, portal) < .075)) {
      if (run.length > 1) body += `<path d="${data(run, ox, oy)}" class="rim"/>`;
      run = [];
    } else run.push(p);
  }
  if (run.length > 1) body += `<path d="${data(run, ox, oy)}" class="rim"/>`;
  for (const edge of maze.edges) {
    const points = opened.has(edge.id) ? [] : [edge.points];
    if (opened.has(edge.id)) {
      const gap = Math.min(.15, edge.length), from = (edge.length - gap) / 2;
      const first = split(edge.points, 0, from), second = split(edge.points, from + gap, edge.length);
      if (first.length > 1 && polylineLength(first) > .006) points.push(first);
      if (second.length > 1 && polylineLength(second) > .006) points.push(second);
    }
    for (const part of points) body += `<path d="${data(part, ox, oy)}" class="wall"/>`;
  }
  if (maze.pair) {
    const graph = maze.nodes.map(() => []);
    for (const edge of maze.opened) { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); }
    const parents = new Map([[maze.pair[0].id, null]]), queue = [maze.pair[0].id];
    for (let cursor = 0; cursor < queue.length && !parents.has(maze.pair[1].id); cursor++) {
      for (const next of graph[queue[cursor]]) if (!parents.has(next)) { parents.set(next, queue[cursor]); queue.push(next); }
    }
    const route = [];
    for (let at = maze.pair[1].id; at !== null; at = parents.get(at)) route.push(maze.nodes[at].center);
    route.reverse();
    if (index === 0) body += `<path d="${data(route, ox, oy)}" class="route"/>`;
    for (const [which, node] of maze.pair.entries()) {
      const point = portals[which];
      const x = ox + 250 + point.x * SCALE, y = oy + 250 + point.y * SCALE;
      body += `<circle cx="${x}" cy="${y}" r="4" class="${which ? 'exit' : 'start'}"/><text x="${x}" y="${y - 9}" class="portal" text-anchor="middle">${which ? 'EXIT' : 'START'}</text>`;
    }
  }
  return body;
}

const specs = [{ pitch: .15, warp: .05, mode: 'depth-first' }, { pitch: .15, warp: .05, mode: 'kruskal' }, { pitch: .16, warp: .043, mode: 'depth-first' }, { pitch: .17, warp: .037, mode: 'depth-first' }];
const seeds = [0, 7, 11, 17]; const panels = specs.map((spec, i) => panel(seeds[i], spec, i));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="1050" viewBox="0 0 1050 1050"><style>.card{fill:#fffdf7;stroke:#ddd2c0;stroke-width:1}.title{font:12px system-ui;fill:#40362d}.wall{fill:none;stroke:#4b4034;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302820;stroke-width:3.3;stroke-linecap:round;stroke-linejoin:round}.start{fill:#467857;stroke:white;stroke-width:1.4}.exit{fill:#a1474f;stroke:white;stroke-width:1.4}.portal{font:10px system-ui;fill:#594637}.route{fill:none;stroke:#bc7147;stroke-width:2;opacity:.65;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e7dfcf"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-curved-grid-maze.svg', svg);
console.log(JSON.stringify(specs.map((spec, i) => { const maze = generate(seeds[i], spec.pitch, spec.warp, spec.mode); return { ...spec, seed: seeds[i], regions: maze?.nodes.length, sharedWalls: maze?.edges.length, openedPassages: maze?.opened.length, loops: maze ? maze.opened.length - maze.nodes.length + 1 : null }; }), null, 2));
