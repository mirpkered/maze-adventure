import { mkdir, writeFile } from 'node:fs/promises';

const OUT = new URL('../../docs/assets/heart-phase6d-1b/', import.meta.url);
const SCALE_PX_PER_WORLD = 400 / 2.32;
const WORLD_PER_PX = 2.32 / 400;
const CSS_PER_WORLD = 22.42 / 0.15;
const TARGET_PX = 0.15 * SCALE_PX_PER_WORLD;
const FOOTPRINT_WORLD = 0.03248 + 0.006235;
const WALL = '#493e34';
const BG = '#fffdf7';
const ROUTE = '#b75d38';

const p = (x, y) => ({ x, y });
const profiles = {
  candidate2: {
    id: 'candidate2',
    title: 'Candidate 2 · rounder lobes',
    segments: [
      [p(200,112),p(207,72),p(242,47),p(282,56)],
      [p(282,56),p(335,65),p(368,104),p(361,159)],
      [p(361,159),p(352,242),p(270,321),p(200,362)],
      [p(200,362),p(130,321),p(48,242),p(39,159)],
      [p(39,159),p(32,104),p(65,65),p(118,56)],
      [p(118,56),p(158,47),p(193,72),p(200,112)],
    ],
  },
  candidate3: {
    id: 'candidate3',
    title: 'Candidate 3 · fuller lower body',
    segments: [
      [p(200,105),p(208,77),p(240,62),p(273,67)],
      [p(273,67),p(322,74),p(358,111),p(352,165)],
      [p(352,165),p(344,229),p(262,294),p(200,347)],
      [p(200,347),p(138,294),p(56,229),p(48,165)],
      [p(48,165),p(42,111),p(78,74),p(127,67)],
      [p(127,67),p(160,62),p(192,77),p(200,105)],
    ],
  },
};
const archs = [
  {
    id: 'c2',
    title: 'C2 · distributed elliptical field',
    kind: 'quad',
    spacing: 25.9,
    map: (u, v) => {
      const a = 0.12 * Math.sin((v + 35) / 74) + 0.035 * Math.sin(u / 80);
      return p(200 + u * Math.cos(a) - v * Math.sin(a), 205 + u * Math.sin(a) + v * Math.cos(a));
    },
  },
  {
    id: 'd2',
    title: 'D2 · adaptive rounded field',
    kind: 'quad',
    spacing: 25.9,
    map: (u, v) => p(
      200 + u + 11 * Math.sin(v / 64) + 4 * Math.sin((u + v) / 47),
      205 + v + 10 * Math.sin(u / 69) + 3 * Math.sin((v - u) / 52),
    ),
  },
  {
    id: 'e',
    title: 'E · distributed swept regions',
    kind: 'quad',
    spacing: 25.9,
    map: (u, v) => p(
      200 + u + 0.11 * v + 12 * Math.sin((v + 15) / 57) + 4 * Math.sin((u + v) / 46),
      205 + v + 13 * Math.sin((u - 22) / 67) + 4 * Math.sin((u + v) / 58),
    ),
  },
  {
    id: 'f',
    title: 'F · adaptive curved triangles',
    kind: 'tri',
    spacing: 30,
    map: (u, v) => p(
      200 + u + 6 * Math.sin((v + 0.38 * u) / 88) + 2 * Math.sin(u / 76),
      205 + v + 6 * Math.sin((u - 0.23 * v) / 92) + 2 * Math.sin(v / 84),
    ),
  },
];

function cubic(b, t) {
  const u = 1 - t;
  return p(
    u ** 3 * b[0].x + 3 * u * u * t * b[1].x + 3 * u * t * t * b[2].x + t ** 3 * b[3].x,
    u ** 3 * b[0].y + 3 * u * u * t * b[1].y + 3 * u * t * t * b[2].y + t ** 3 * b[3].y,
  );
}
function sampleOutline(profile, n = 55) {
  return profile.segments.flatMap((b) => Array.from({ length: n }, (_, i) => cubic(b, i / n)));
}
function path(points, close = false) {
  return points.map((q, i) => (i ? 'L' : 'M') + q.x.toFixed(2) + ',' + q.y.toFixed(2)).join('') + (close ? 'Z' : '');
}
function outlinePath(profile) {
  const first = profile.segments[0][0];
  return 'M' + first.x + ',' + first.y + profile.segments.map(b => 'C' + b[1].x + ',' + b[1].y + ' ' + b[2].x + ',' + b[2].y + ' ' + b[3].x + ',' + b[3].y).join('') + 'Z';
}
function inside(q, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function closest(q, poly) {
  let best = poly[0], d = Infinity;
  for (const v of poly) {
    const dv = distance(q, v);
    if (dv < d) { best = v; d = dv; }
  }
  return { ...best };
}
function rng(seed) {
  let x = (seed + 1) >>> 0 || 0x9e3779b9;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
function key(i, j, k = '') { return i + ',' + j + k; }
function quadMaze(arch, profile, seed) {
  const polygon = sampleOutline(profile);
  const pointAt = (i, j) => arch.map(i * arch.spacing, j * arch.spacing);
  const cells = [], by = new Map();
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) {
    const center = pointAt(i, j);
    if (!inside(center, polygon)) continue;
    const c = { id: 'q' + i + '_' + j, i, j, center, edges: [] };
    cells.push(c); by.set(key(i, j), c);
  }
  const edges = [];
  for (const c of cells) for (const [di, dj] of [[1, 0], [0, 1]]) {
    const n = by.get(key(c.i + di, c.j + dj));
    if (!n) continue;
    let samples;
    if (di) samples = Array.from({ length: 13 }, (_, k) => pointAt(c.i + 0.5, c.j - 0.5 + k / 12));
    else samples = Array.from({ length: 13 }, (_, k) => pointAt(c.i - 0.5 + k / 12, c.j + 0.5));
    const e = { id: 'e' + edges.length, a: c, b: n, samples, midpoint: samples[6], kind: 'shared' };
    c.edges.push(e); n.edges.push(e); edges.push(e);
  }
  return finishMaze(arch, profile, seed, polygon, cells, edges);
}
function triMaze(arch, profile, seed) {
  const polygon = sampleOutline(profile);
  const s = arch.spacing, h = s * Math.sqrt(3) / 2;
  const vertex = (i, j) => {
    const u = s * (i + j / 2);
    const v = h * j;
    return arch.map(u, v);
  };
  const triangles = [];
  for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) {
    const A = { id: i + ',' + j, i, j, q: vertex(i, j) };
    const B = { id: (i + 1) + ',' + j, i: i + 1, j, q: vertex(i + 1, j) };
    const C = { id: i + ',' + (j + 1), i, j: j + 1, q: vertex(i, j + 1) };
    const D = { id: (i + 1) + ',' + (j + 1), i: i + 1, j: j + 1, q: vertex(i + 1, j + 1) };
    const t1 = [A, B, C], t2 = [B, D, C];
    for (const vs of [t1, t2]) {
      const center = p(vs.reduce((n, v) => n + v.q.x, 0) / 3, vs.reduce((n, v) => n + v.q.y, 0) / 3);
      if (!inside(center, polygon)) continue;
      triangles.push({ id: 't' + triangles.length, center, vertices: vs, edges: [] });
    }
  }
  const edgeMap = new Map(), edges = [];
  for (const c of triangles) for (let i = 0; i < 3; i++) {
    const va = c.vertices[i], vb = c.vertices[(i + 1) % 3];
    const id = [va.id, vb.id].sort().join('|');
    let e = edgeMap.get(id);
    if (!e) {
      const samples = Array.from({ length: 13 }, (_, k) => {
        const t = k / 12, u = (va.i * (1 - t) + vb.i * t), v = (va.j * (1 - t) + vb.j * t);
        return vertex(u, v);
      });
      e = { id: 'e' + edges.length, va, vb, samples, midpoint: samples[6], a: c, b: null, kind: 'boundary' };
      edgeMap.set(id, e); edges.push(e);
    } else if (!e.b) {
      e.b = c; e.kind = 'shared';
      e.a.edges.push(e); c.edges.push(e);
    } else {
      throw new Error('Non-manifold prototype edge ' + id);
    }
  }
  const internal = edges.filter(e => e.b);
  return finishMaze(arch, profile, seed, polygon, triangles, internal, edges);
}
function finishMaze(arch, profile, seed, polygon, cells, edges, allEdges = edges) {
  const random = rng(seed + arch.id.charCodeAt(0) * 997 + (profile.id === 'candidate3' ? 13 : 71));
  const visited = new Set(), stack = [], tree = new Set();
  const startCell = cells.reduce((best, c) => c.center.x < best.center.x ? c : best, cells[0]);
  stack.push(startCell); visited.add(startCell.id);
  while (stack.length) {
    const current = stack[stack.length - 1];
    const options = current.edges.filter(e => {
      const other = e.a === current ? e.b : e.a;
      return other && !visited.has(other.id);
    });
    if (!options.length) { stack.pop(); continue; }
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]];
    }
    const edge = options[0], next = edge.a === current ? edge.b : edge.a;
    tree.add(edge.id); visited.add(next.id); stack.push(next);
  }
  const connected = visited.size === cells.length;
  const extras = edges.filter(e => !tree.has(e.id) && random() < 0.035);
  const open = new Set([...tree, ...extras.map(e => e.id)]);
  const adjacency = new Map(cells.map(c => [c.id, []]));
  for (const e of edges) if (open.has(e.id)) {
    adjacency.get(e.a.id).push(e.b);
    adjacency.get(e.b.id).push(e.a);
  }
  const start = cells.reduce((best, c) => distance(c.center, p(65, 155)) < distance(best.center, p(65, 155)) ? c : best, cells[0]);
  const exit = cells.reduce((best, c) => distance(c.center, p(205, 338)) < distance(best.center, p(205, 338)) ? c : best, cells[0]);
  const parents = new Map([[start.id, null]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (c === exit) break;
    for (const n of adjacency.get(c.id)) if (!parents.has(n.id)) { parents.set(n.id, c); queue.push(n); }
  }
  const routeCells = [];
  if (parents.has(exit.id)) for (let c = exit; c; c = parents.get(c.id)) routeCells.unshift(c);
  const routeParts = [];
  for (let i = 1; i < routeCells.length; i++) {
    const a = routeCells[i - 1], b = routeCells[i];
    const e = edges.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (e) routeParts.push(e.midpoint);
  }
  const routePoints = [];
  if (routeCells.length) {
    routePoints.push(routeCells[0].center);
    for (let i = 1; i < routeCells.length; i++) {
      routePoints.push(routeParts[i - 1], routeCells[i].center);
    }
  }
  const routeLengthPx = routePoints.reduce((sum, q, i) => sum + (i ? distance(routePoints[i - 1], q) : 0), 0);
  const routeLengthWorld = routeLengthPx * WORLD_PER_PX;
  const degrees = routeCells.slice(1, -1).map(c => adjacency.get(c.id).length);
  const decisions = degrees.filter(deg => deg >= 3).length;
  const boundsDensity = regionCounts(cells);
  const widthSamples = arch.kind === 'quad' ? quadWidths(arch, cells) : triangleWidths(cells);
  const measured = widthSamples.map(v => v * WORLD_PER_PX);
  const openMeasured = edges.filter(e => open.has(e.id)).map(e => pathLength(e.samples) * WORLD_PER_PX);
  const minCorridor = Math.min(...measured);
  const maxCorridor = Math.max(...measured);
  const minPortal = Math.min(...openMeasured);
  const portalLegal = Math.max(0, minPortal - 2 * FOOTPRINT_WORLD);
  const cellLegal = Math.max(0, minCorridor - 2 * FOOTPRINT_WORLD);
  // Clean layouts are the default. Solved companions add the graph-derived
  // route explicitly after this SVG has been generated.
  const sPath = '';
  const gridWalls = [];
  for (const e of edges) {
    if (open.has(e.id)) continue;
    gridWalls.push(wallSegments(e.samples, 0));
  }
  const svg = renderSvg(arch, profile, polygon, cells, gridWalls.join(''), sPath, start, exit, seed, {
    cells: cells.length, adjacency: edges.length, open: open.size, loops: extras.length,
    solutionEdges: Math.max(0, routeCells.length - 1), solutionLengthWorld: routeLengthWorld,
    decisions, connected, minimumSpanWorld: minCorridor, maximumSpanWorld: maxCorridor,
    minimumPortalWorld: minPortal, estimatedLegalPortalWorld: portalLegal,
  });
  return {
    arch, profile, seed, cells, edges, open, tree, extras, connected, routeCells, routePoints,
    metrics: {
      regions: cells.length, adjacencies: edges.length, passages: open.size,
      loops: extras.length, solutionEdges: Math.max(0, routeCells.length - 1),
      solutionLengthWorld: Number(routeLengthWorld.toFixed(4)), decisions,
      connected, fingerprint: fingerprint(cells, open), width: stats(measured), portal: stats(openMeasured),
      estimatedMinimumLegalCellCenterWorld: Number(cellLegal.toFixed(4)),
      estimatedMinimumLegalCellCenterCss390: Number((cellLegal * CSS_PER_WORLD).toFixed(2)),
      estimatedMinimumLegalCellCenterCss320: Number((cellLegal * CSS_PER_WORLD * 320 / 390).toFixed(2)),
      estimatedMinimumLegalPortalWorld: Number(portalLegal.toFixed(4)),
      estimatedMinimumLegalPortalCss: Number((portalLegal * CSS_PER_WORLD).toFixed(2)),
      density: boundsDensity,
      note: 'Widths are local region-span proxies from prototype cells; carved openings remove the complete shared wall. Pencil clearance is an envelope estimate only, not production tracer validation.',
    },
    svg,
  };
}
function quadWidths(arch, cells) {
  const result = [];
  for (const c of cells) {
    const a = arch.map((c.i - 0.5) * arch.spacing, (c.j - 0.5) * arch.spacing);
    const b = arch.map((c.i + 0.5) * arch.spacing, (c.j - 0.5) * arch.spacing);
    const d = arch.map((c.i - 0.5) * arch.spacing, (c.j + 0.5) * arch.spacing);
    const e = arch.map((c.i + 0.5) * arch.spacing, (c.j + 0.5) * arch.spacing);
    const mid = (x, y) => p((x.x + y.x) / 2, (x.y + y.y) / 2);
    result.push(distance(mid(a, d), mid(b, e)));
    result.push(distance(mid(a, b), mid(d, e)));
  }
  return result;
}
function triangleWidths(cells) {
  const result = [];
  for (const c of cells) {
    const v = c.vertices.map(x => x.q);
    for (let i = 0; i < 3; i++) {
      const a = v[i], b = v[(i + 1) % 3], c0 = v[(i + 2) % 3];
      const area2 = Math.abs((b.x - a.x) * (c0.y - a.y) - (b.y - a.y) * (c0.x - a.x));
      result.push(area2 / distance(a, b));
    }
  }
  return result;
}
function pathLength(points) {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += distance(points[i - 1], points[i]);
  return sum;
}
function stats(vals) {
  const s = [...vals].sort((a, b) => a - b);
  const at = q => s[Math.min(s.length - 1, Math.round((s.length - 1) * q))] ?? 0;
  const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  return { count: s.length, min: Number(at(0).toFixed(4)), p10: Number(at(0.1).toFixed(4)), median: Number(at(0.5).toFixed(4)), mean: Number(mean.toFixed(4)), p90: Number(at(0.9).toFixed(4)), max: Number(at(1).toFixed(4)), withinTargetPct: Number((s.filter(v => v >= 0.135 && v <= 0.165).length / Math.max(1, s.length) * 100).toFixed(1)) };
}
function fingerprint(cells, open) {
  const source = cells.map(c => c.id).sort().join(';') + '|' + [...open].sort().join(';');
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) { hash ^= source.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function regionCounts(cells) {
  const regions = {
    upperLeft: q => q.x < 200 && q.y < 155,
    upperRight: q => q.x >= 200 && q.y < 155,
    middleLeft: q => q.x < 200 && q.y >= 155 && q.y < 260,
    middleRight: q => q.x >= 200 && q.y >= 155 && q.y < 260,
    lowerLeft: q => q.x < 200 && q.y >= 260,
    lowerRight: q => q.x >= 200 && q.y >= 260,
  };
  return Object.fromEntries(Object.entries(regions).map(([name, test]) => [name, cells.filter(c => test(c.center)).length]));
}
function wallSegments(points, openingFraction) {
  if (openingFraction <= 0) return '<path class="wall" d="' + path(points) + '"/>';
  const total = pathLength(points), gap = total * openingFraction;
  const start = (total - gap) / 2, end = (total + gap) / 2;
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const part = (a, b) => {
    const out = [atLength(points, lengths, a)];
    for (let i = 1; i < points.length - 1; i++) if (lengths[i] > a && lengths[i] < b) out.push(points[i]);
    out.push(atLength(points, lengths, b));
    return '<path class="wall" d="' + path(out) + '"/>';
  };
  return part(0, start) + part(end, total);
}
function atLength(points, lengths, d) {
  let i = lengths.findIndex(v => v >= d);
  if (i < 1) return { ...points[0] };
  const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
  return p(points[i - 1].x + (points[i].x - points[i - 1].x) * t, points[i - 1].y + (points[i].y - points[i - 1].y) * t);
}
function renderSvg(arch, profile, polygon, cells, walls, route, start, exit, seed, metrics) {
  const outline = outlinePath(profile);
  const sp = closest(p(65, 155), polygon), ep = closest(p(205, 348), polygon);
  const startAngle = Math.atan2(sp.y - 205, sp.x - 200);
  const exitAngle = Math.atan2(ep.y - 205, ep.x - 200);
  const perimeterGap = (q, angle) => {
    const t = p(-Math.sin(angle), Math.cos(angle));
    return '<path class="erase" d="M' + (q.x - t.x * 8).toFixed(2) + ',' + (q.y - t.y * 8).toFixed(2) + 'L' + (q.x + t.x * 8).toFixed(2) + ',' + (q.y + t.y * 8).toFixed(2) + '"/>';
  };
  const routeMarkup = route ? '<g clip-path="url(#heartClip)">' + route + '</g>' : '';
  const footer = arch.title + ' · ' + profile.title + ' · seed ' + seed + ' · ' + metrics.cells + ' regions · graph solution ' + metrics.solutionEdges + ' transitions · ' + (route ? 'solution shown' : 'unsolved');
  const body = '<defs><clipPath id="heartClip"><path d="' + outline + '"/></clipPath></defs>'
    + '<text class="title" x="40" y="42">' + footer + '</text>'
    + '<text class="subtitle" x="40" y="62">Research prototype · shared-wall region graph · not production gameplay</text>'
    + '<g clip-path="url(#heartClip)">' + walls + '</g>'
    + '<path class="rim" d="' + outline + '"/>'
    + perimeterGap(sp, startAngle) + perimeterGap(ep, exitAngle)
    + '<circle class="start" cx="' + start.center.x.toFixed(1) + '" cy="' + start.center.y.toFixed(1) + '" r="4.1"/>'
    + '<circle class="exit" cx="' + exit.center.x.toFixed(1) + '" cy="' + exit.center.y.toFixed(1) + '" r="4.1"/>'
    + '<text class="label" x="' + (start.center.x - 27).toFixed(1) + '" y="' + (start.center.y - 10).toFixed(1) + '">START</text>'
    + '<text class="label" x="' + (exit.center.x + 6).toFixed(1) + '" y="' + (exit.center.y + 12).toFixed(1) + '">EXIT</text>'
    + routeMarkup
    + '<text class="small" x="40" y="398">Target span .150 world units · ' + metrics.cells + ' regions · ' + metrics.adjacency + ' adjacencies · ' + metrics.open + ' openings · ' + metrics.loops + ' extra loops</text>';
  return svgBase(960, 430, body, footer);
}
function svgBase(w, h, body, title) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><title>' + title + '</title><style>'
    + '.bg{fill:' + BG + '}.card{fill:#fffdf7;stroke:#ddd3c2;stroke-width:1}.title,.ptitle{font:600 17px system-ui;fill:#44392d}.ptitle{font-size:14px}.subtitle,.small,.psub{font:11px system-ui;fill:#6c6257}.psub{font-size:9px}.small{font-size:10px}.wall{fill:none;stroke:' + WALL + ';stroke-width:2.25;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#3f352c;stroke-width:3.1;stroke-linecap:round;stroke-linejoin:round}.erase{fill:none;stroke:' + BG + ';stroke-width:9;stroke-linecap:round}.route{fill:none;stroke:' + ROUTE + ';stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:.8}.start{fill:#55846c;stroke:white;stroke-width:1.3}.exit{fill:#ba5c68;stroke:white;stroke-width:1.3}.label{font:700 8px system-ui;fill:#665c50}.measure path{stroke:#287e9f;stroke-width:1.4}'
    + '</style><rect class="bg" width="100%" height="100%"/>' + body + '</svg>';
}
function visualPanel(result, x, y, w, h, solved) {
  const svg = result.svg;
  const gMatch = svg.match(/<g clip-path="url\(#heartClip\)">([\s\S]*?)<\/g>/);
  const outline = outlinePath(result.profile);
  const interior = gMatch ? gMatch[1] : '';
  const route = solved ? '<path class="route" d="' + path(result.routePoints) + '"/>' : '';
  const scale = 0.76;
  return '<g transform="translate(' + x + ',' + y + ')"><rect class="card" width="' + w + '" height="' + h + '" rx="12"/>'
    + '<text class="ptitle" x="14" y="23">' + result.arch.title + '</text>'
    + '<text class="psub" x="14" y="40">' + result.profile.title + ' · seed ' + result.seed + ' · ' + result.cells.length + ' regions' + (solved ? ' · graph solution' : '') + '</text>'
    + '<g transform="translate(' + (w / 2 - 200 * scale) + ',' + 56 + ') scale(' + scale + ')"><defs><clipPath id="clip' + x + '"><path d="' + outline + '"/></clipPath></defs><g clip-path="url(#clip' + x + ')">' + interior + '</g><path class="rim" d="' + outline + '"/>' + route + '</g></g>';
}
function comparison(results) {
  const cards = results.map((r, i) => visualPanel(r, 20 + i * 350, 20, 330, 350, i === 2 || i === 3)).join('');
  return svgBase(1430, 390, '<text class="title" x="20" y="18">Distributed Heart architecture comparison · seed 7</text>' + cards, 'Distributed Heart maze architecture comparison');
}
function silhouetteMazeComparison(results) {
  const cards = results.map((r, i) => visualPanel(r, 18 + i * 600, 28, 580, 540, false)).join('');
  return svgBase(1216, 590, '<text class=\"title\" x=\"18\" y=\"20\">F mesh · same seed · alternative outer silhouettes</text>' + cards, 'Candidate 2 and 3 with F region mesh');
}
function contactSheet(results, title) {
  const cards = results.map((r, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    return visualPanel(r, 12 + col * 355, 28 + row * 345, 340, 330, false);
  }).join('');
  return svgBase(1450, 28 + Math.ceil(results.length / 4) * 345, '<text class="title" x="16" y="20">' + title + '</text>' + cards, title);
}
function widthDiagnostics(results) {
  const cards = results.map((r, i) => {
    const wallMarkup = r.svg.match(/<g clip-path="url\(#heartClip\)">([\s\S]*?)<\/g>/)[1];
    const col = i % 2, row = Math.floor(i / 2);
    const line1 = r.profile.title + ' · seed ' + r.seed + ' · ' + r.metrics.regions + ' regions · cell-span proxy min/median/max ' + r.metrics.width.min + '/' + r.metrics.width.median + '/' + r.metrics.width.max + ' u';
    const line2 = r.metrics.width.withinTargetPct + '% within target · carved opening minimum ' + r.metrics.portal.min + ' u · estimated legal portal center ' + r.metrics.estimatedMinimumLegalPortalCss + ' CSS px';
    return '<g transform="translate(' + (10 + col * 820) + ',' + (16 + row * 430) + ')"><rect class="card" width="800" height="410" rx="12"/>'
      + '<text class="title" x="14" y="22">' + r.arch.title + '</text><text class="small" x="14" y="40">' + line1 + '</text><text class="small" x="14" y="54">' + line2 + '</text>'
      + '<g transform="translate(275,65) scale(.86)"><defs><clipPath id="widthClip' + i + '"><path d="' + outlinePath(r.profile) + '"/></clipPath></defs><g clip-path="url(#widthClip' + i + ')">' + wallMarkup
      + '<g class="measure">' + crossSections(r) + '</g></g><path class="rim" d="' + outlinePath(r.profile) + '"/></g></g>';
  }).join('');
  return svgBase(1660, 16 + Math.ceil(results.length / 2) * 430, cards, 'Width and opening diagnostics');
}
function crossSections(r) {
  const samples = [];
  for (const c of r.cells) {
    const arch = r.arch;
    if (arch.kind === 'quad') {
      const a = arch.map((c.i - .5) * arch.spacing, c.j * arch.spacing);
      const b = arch.map((c.i + .5) * arch.spacing, c.j * arch.spacing);
      if (c.j % 2 === 0 && c.i % 2 === 0) samples.push([a, b]);
    } else {
      const v = c.vertices.map(x => x.q);
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3], opposite = v[(k + 2) % 3];
        if ((c.center.x + c.center.y + k) % 2 === 0) samples.push([opposite, p((a.x + b.x) / 2, (a.y + b.y) / 2)]);
      }
    }
  }
  return samples.slice(0, 60).map(ab => '<path d="M' + ab[0].x + ',' + ab[0].y + 'L' + ab[1].x + ',' + ab[1].y + '"/>').join('');
}
function densitySheet(results) {
  const cards = results.map((r, i) => {
    const vals = Object.entries(r.metrics.density).map(([k, v]) => k + ' ' + v).join(' · ');
    const col = i % 2, row = Math.floor(i / 2);
    return '<g transform="translate(' + (12 + col * 625) + ',' + (16 + row * 410) + ')"><rect class="card" width="610" height="390" rx="12"/>'
      + '<text class="title" x="14" y="23">' + r.arch.title + '</text><text class="small" x="14" y="42">' + r.profile.title + ' · seed ' + r.seed + ' · region-center counts: ' + vals + '</text>'
      + '<g transform="translate(170,55) scale(.72)">' + regionOverlay(r) + '</g></g>';
  }).join('');
  return svgBase(1260, 30 + Math.ceil(results.length / 2) * 410, cards, 'Regional maze density');
}
function regionOverlay(r) {
  const polys = [];
  for (const c of r.cells) {
    const color = c.center.x < 135 ? '#e8b4a6' : c.center.x > 265 ? '#c0d5c5' : c.center.y < 165 ? '#e9d8a9' : c.center.y > 260 ? '#c6c0dc' : '#b5d6df';
    polys.push('<circle cx="' + c.center.x + '" cy="' + c.center.y + '" r="3.2" fill="' + color + '"/>');
  }
  return '<path class="rim" d="' + outlinePath(r.profile) + '"/>' + polys.join('');
}
function silhouettes() {
  const old6 = Array.from({ length: 160 }, (_, i) => p(200 + 154 * Math.cos(i * Math.PI * 2 / 160), 210 + 141 * Math.sin(i * Math.PI * 2 / 160)));
  const cards = [profiles.candidate2, profiles.candidate3].map((profile, i) => '<g transform="translate(' + (30 + i * 300) + ',35)"><text class="title" x="0" y="0">' + profile.title + '</text><g transform="translate(25,15) scale(.62)"><path class="rim" d="' + outlinePath(profile) + '"/></g></g>').join('');
  return svgBase(680, 270, '<text class="title" x="20" y="24">Phase 6D-1B outline focus</text>' + cards, 'Candidate 2 and Candidate 3 silhouettes');
}
function largeSvg(r, solved) {
  const wallMarkup = r.svg.match(/<g clip-path="url\(#heartClip\)">([\s\S]*?)<\/g>/)[1];
  const scale = 2.2;
  const x = (1200 - 400 * scale) / 2;
  const outline = outlinePath(r.profile);
  const route = solved ? '<path class="route" d="' + path(r.routePoints) + '"/>' : '';
  const start = r.routeCells[0], exit = r.routeCells.at(-1);
  const body = '<text class="title" x="50" y="58">' + r.arch.title + ' · ' + r.profile.title + ' · seed ' + r.seed + (solved ? ' · graph-derived solution' : ' · unsolved') + '</text>'
    + '<text class="subtitle" x="50" y="82">' + r.cells.length + ' connected regions · ' + r.metrics.solutionEdges + ' solution transitions · research geometry, not production gameplay</text>'
    + '<g transform="translate(' + x + ',120) scale(' + scale + ')"><defs><clipPath id="largeClip"><path d="' + outline + '"/></clipPath></defs><g clip-path="url(#largeClip)">' + wallMarkup + route + '</g><path class="rim" d="' + outline + '"/>'
    + '<circle class="start" cx="' + start.center.x + '" cy="' + start.center.y + '" r="3.6"/><circle class="exit" cx="' + exit.center.x + '" cy="' + exit.center.y + '" r="3.6"/></g>'
    + '<text class="small" x="50" y="1000">Target ordinary span .150 world units · local width and opening metrics are in the separate diagnostics</text>';
  return svgBase(1200, 1040, body, r.arch.title + ' Heart maze · seed ' + r.seed);
}
function save(name, content) { return writeFile(new URL(name, OUT), content, 'utf8'); }

await mkdir(OUT, { recursive: true });
const all = [];
for (const arch of archs) for (const profile of [profiles.candidate2, profiles.candidate3]) {
  const sampleCount = arch.id === 'c2' || arch.id === 'd2' ? 3 : 10;
  for (let seed = 0; seed < sampleCount; seed++) {
    const started = performance.now();
    const result = arch.kind === 'quad' ? quadMaze(arch, profile, seed) : triMaze(arch, profile, seed);
    result.metrics.generationMs = Number((performance.now() - started).toFixed(3));
    all.push(result);
  }
}
const deterministicChecks = archs.map(arch => {
  const original = all.find(r => r.arch.id === arch.id && r.profile.id === 'candidate3' && r.seed === 0);
  const repeated = arch.kind === 'quad' ? quadMaze(arch, profiles.candidate3, 0) : triMaze(arch, profiles.candidate3, 0);
  return { architecture: arch.id, seed: 0, matches: original.metrics.fingerprint === repeated.metrics.fingerprint };
});
const selectedForComparisons = archs.map(arch => {
  const r = all.find(x => x.arch.id === arch.id && x.profile.id === 'candidate3' && x.seed === 7);
  return r || all.find(x => x.arch.id === arch.id && x.profile.id === 'candidate3');
});
for (const r of selectedForComparisons) {
  await save('candidate-' + r.arch.id + '-seed-' + r.seed + '.svg', largeSvg(r, false));
  await save('candidate-' + r.arch.id + '-solved-seed-' + r.seed + '.svg', largeSvg(r, true));
}
const contact = all.filter(r => (r.arch.id === 'e' || r.arch.id === 'f') && r.profile.id === 'candidate3' && r.seed < 10);
const comp = selectedForComparisons;
const widths = all.filter(r => r.profile.id === 'candidate3' && [0, 7, 9].includes(r.seed));
const fSilhouetteExamples = ['candidate2', 'candidate3'].map(id => all.find(r => r.arch.id === 'f' && r.profile.id === id && r.seed === 7));
for (const r of fSilhouetteExamples) {
  await save('candidate-f-' + r.profile.id + '-seed-7.svg', largeSvg(r, false));
  await save('candidate-f-' + r.profile.id + '-solved-seed-7.svg', largeSvg(r, true));
}
await save('heart-phase6d1b-silhouettes.svg', silhouettes());
await save('heart-phase6d1b-architecture-comparison.svg', comparison(comp));
await save('heart-phase6d1b-f-silhouette-layout-comparison.svg', silhouetteMazeComparison(fSilhouetteExamples));
await save('heart-phase6d1b-contact-sheet.svg', contactSheet(contact, 'Distributed mesh layouts · Candidate 3 silhouette · deterministic seeds 0–9'));
await save('heart-phase6d1b-width-diagnostics.svg', widthDiagnostics(widths));
await save('heart-phase6d1b-density-diagnostics.svg', densitySheet(widths));
const data = {
  design: 'Research-only distributed shared-wall prototypes. No production integration.',
  targetWidthWorld: 0.15,
  toleranceWorld: [0.135, 0.165],
  displayScale: { svgPxPerWorld: SCALE_PX_PER_WORLD, estimatedCssPxPerWorld: CSS_PER_WORLD },
  architectures: archs.map(a => ({ id: a.id, title: a.title, kind: a.kind })),
  deterministicChecks,
  summary: archs.map(a => {
    const r = all.filter(x => x.arch.id === a.id && x.profile.id === 'candidate3');
    const timings = r.map(x => x.metrics.generationMs).sort((x, y) => x - y);
    const unique = new Set(r.map(x => x.metrics.fingerprint)).size;
    const at = q => timings[Math.round((timings.length - 1) * q)] ?? 0;
    return {
      architecture: a.id,
      samples: r.length,
      connected: r.filter(x => x.connected).length,
      uniqueFingerprints: unique,
      generationMs: { mean: Number((timings.reduce((s, x) => s + x, 0) / Math.max(1, timings.length)).toFixed(3)), median: Number(at(.5).toFixed(3)), p95: Number(at(.95).toFixed(3)), max: Number(at(1).toFixed(3)) },
      regions: { min: Math.min(...r.map(x => x.metrics.regions)), max: Math.max(...r.map(x => x.metrics.regions)) },
      passages: { min: Math.min(...r.map(x => x.metrics.passages)), max: Math.max(...r.map(x => x.metrics.passages)) },
      decisionsOnSolution: { mean: Number((r.reduce((s, x) => s + x.metrics.decisions, 0) / Math.max(1, r.length)).toFixed(2)), min: Math.min(...r.map(x => x.metrics.decisions)), max: Math.max(...r.map(x => x.metrics.decisions)) },
      solutionLengthWorld: { mean: Number((r.reduce((s, x) => s + x.metrics.solutionLengthWorld, 0) / Math.max(1, r.length)).toFixed(3)), min: Math.min(...r.map(x => x.metrics.solutionLengthWorld)), max: Math.max(...r.map(x => x.metrics.solutionLengthWorld)) },
    };
  }),
  sampleResults: all.map(r => ({ architecture: r.arch.id, silhouette: r.profile.id, seed: r.seed, ...r.metrics })),
  limitations: [
    'This prototype uses a curved shared-wall region mesh and clipped outer boundary; it is not a production tracer or collision engine.',
    'Width values are local region-span proxies. A complete swept-polygon clearance model was not implemented.',
    'Opening clearance is estimated from the opening length and accepted Circle marker/wall envelope. It is not a collision result.',
    'Candidate 2 and Candidate 3 use cubic outlines from prior Phase 6D research. Silhouette candidates have not been approved by the user.',
  ],
};
await save('heart-phase6d1b-prototype-metrics.json', JSON.stringify(data, null, 2));
console.log(JSON.stringify({
  output: OUT.pathname,
  samples: all.length,
  summary: archs.map(a => {
    const rs = all.filter(r => r.arch.id === a.id && r.profile.id === 'candidate3');
    return { id: a.id, count: rs.length, meanRegions: Number((rs.reduce((s,r)=>s+r.metrics.regions,0)/rs.length).toFixed(1)), connected: rs.filter(r=>r.connected).length, widthMedian: stats(rs.flatMap(r=>r.arch.kind==='quad'?quadWidths(r.arch,r.cells):triangleWidths(r.cells)).map(v=>v*WORLD_PER_PX)).median, widthRange: [Math.min(...rs.flatMap(r=>r.arch.kind==='quad'?quadWidths(r.arch,r.cells):triangleWidths(r.cells)).map(v=>v*WORLD_PER_PX)).toFixed(3),Math.max(...rs.flatMap(r=>r.arch.kind==='quad'?quadWidths(r.arch,r.cells):triangleWidths(r.cells)).map(v=>v*WORLD_PER_PX)).toFixed(3)] };
  }),
}, null, 2));
