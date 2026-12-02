const RADIUS = 0.94;
const CORRIDOR_WIDTH = 0.16;
const HALF_WIDTH = CORRIDOR_WIDTH / 2;
const SEGMENT_STEP = 0.012;
const RENDER_STEP = 0.008;
// The pencil marker and permanent ink occupy real space. Collision therefore
// constrains the marker center to a smaller region than the visible corridor.
const PENCIL_RADIUS = 0.0238;
const INK_RADIUS = 0.0131;
const CENTER_CLEARANCE = PENCIL_RADIUS + INK_RADIUS;
const LEGAL_RADIUS = HALF_WIDTH - CENTER_CLEARANCE;
const CLEARANCE = CORRIDOR_WIDTH * 1.16;
const WORLD_VIEW_RADIUS = 1.16;
const EPSILON = 1e-9;
const INTERIOR_NODE_COUNT = 42;
const TARGET_RECONNECTION_LOOPS = 1;
const MIN_SOLUTION_LENGTH = 3.0;
const MIN_ROUTE_DECISIONS = 4;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const copy = point => ({ x: point.x, y: point.y });
const pointKey = point => `${point.x.toFixed(4)},${point.y.toFixed(4)}`;

function pointSegmentDistanceSquaredXY(x, y, segment) {
  const t = segment.length2 ? Math.max(0, Math.min(1, ((x - segment.a.x) * segment.dx + (y - segment.a.y) * segment.dy) / segment.length2)) : 0;
  const px = x - segment.a.x - segment.dx * t, py = y - segment.a.y - segment.dy * t;
  return px * px + py * py;
}

/** Stable small PRNG: the seed controls topology and all geometric variation. */
export function createOrganicRandom(seed = 1) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function fingerprint(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// A deformed three-valent planar scaffold establishes readable junctions before
// carving. It is neither a square lattice nor a set of concentric passage rings.
function sampleDisk(random) {
  const side = 0.22, vertices = new Map();
  // Integer honeycomb vertex identities avoid signed-zero and trigonometric
  // deduplication differences between JavaScript engines.
  const corners = [[2,0],[1,1],[-1,1],[-2,0],[-1,-1],[1,-1]];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
    for (const [dx,dy] of corners) {
      const ix = 3*q+dx, iy = 2*r+q+dy;
      const x = ix*side/2, y = iy*Math.sqrt(3)*side/2;
      if (Math.hypot(x,y)<0.91) vertices.set(`${ix},${iy}`, {x,y});
    }
  }
  const angle = random() * Math.PI * 2, phase = random() * Math.PI * 2;
  return [...vertices.values()].map(point => {
    const x = point.x + 0.006 * Math.sin(point.y * 6 + phase), y = point.y + 0.006 * Math.sin(point.x * 5 - phase);
    return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
  });
}

function createCurveClearanceIndex(binSize = CLEARANCE * 1.25) {
  const bins = new Map();
  const rangeFor = (a, b, padding = 0) => ({
    minX: Math.floor((Math.min(a.x, b.x) - padding) / binSize), maxX: Math.floor((Math.max(a.x, b.x) + padding) / binSize),
    minY: Math.floor((Math.min(a.y, b.y) - padding) / binSize), maxY: Math.floor((Math.max(a.y, b.y) + padding) / binSize),
  });
  return {
    add(edge) {
      for (let index = 0; index < edge.points.length - 1; index++) {
        const segment = { a: edge.points[index], b: edge.points[index + 1], edge };
        const bounds = rangeFor(segment.a, segment.b, CLEARANCE);
        for (let x = bounds.minX; x <= bounds.maxX; x++) for (let y = bounds.minY; y <= bounds.maxY; y++) {
          const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
        }
      }
    },
    nearby(a, b) {
      const bounds = rangeFor(a, b), found = new Set();
      for (let x = bounds.minX; x <= bounds.maxX; x++) for (let y = bounds.minY; y <= bounds.maxY; y++) {
        for (const segment of bins.get(`${x},${y}`) ?? []) found.add(segment);
      }
      return found;
    },
  };
}

function makeSafeSpatialNetwork(points) {
  const edges = [];
  for (let a = 0; a < points.length; a++) for (let b = a + 1; b < points.length; b++) {
    const length = distance(points[a], points[b]);
    if (length < 0.24) edges.push({ a, b, length, curvature: 0, points: linePoints(points[a], points[b]) });
  }
  return edges;
}

// Round forced bends in the actual passage centerline. Both incident edges
// meet at the same quadratic midpoint with matching tangents; collision and
// contours receive these exact sampled curves. Three-way forks stay explicit.
function flowCurves(nodes, edges, graph) {
  const original = nodes.map(copy), arms = new Map();
  for (let id = 0; id < nodes.length; id++) {
    const neighbors = graph[id];
    const mids = neighbors.map(next => ({ x: (original[id].x + original[next].x) / 2, y: (original[id].y + original[next].y) / 2 }));
    if (neighbors.length === 2) {
      const [a, b] = mids, v = original[id];
      const evaluate = t => ({ x: (1-t)**2*a.x + 2*t*(1-t)*v.x + t*t*b.x, y: (1-t)**2*a.y + 2*t*(1-t)*v.y + t*t*b.y });
      nodes[id] = evaluate(0.5);
      for (let arm = 0; arm < 2; arm++) {
        const count = 14;
        arms.set(`${id}:${neighbors[arm]}`, Array.from({length: count+1}, (_, i) => evaluate(0.5 + (arm ? 0.5 : -0.5)*i/count)));
      }
    } else {
      if (neighbors.length === 1 && Math.hypot(original[id].x, original[id].y) > 0.83) {
        const to = original[neighbors[0]], length = distance(original[id], to);
        nodes[id] = { x: original[id].x + (to.x-original[id].x)*0.025/length, y: original[id].y + (to.y-original[id].y)*0.025/length };
      }
      for (let arm = 0; arm < neighbors.length; arm++) arms.set(`${id}:${neighbors[arm]}`, linePoints(nodes[id], mids[arm]));
    }
  }
  return edges.map(edge => {
    const points = [...arms.get(`${edge.a}:${edge.b}`), ...[...arms.get(`${edge.b}:${edge.a}`)].reverse().slice(1)];
    const length = points.slice(1).reduce((total, point, i) => total + distance(point, points[i]), 0);
    return { ...edge, points, length, curvature: 0 };
  });
}

function makeOrganicTree(points, candidates, random) {
  const graph = points.map(() => []);
  for (const edge of candidates) { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); }
  if (graph.some(neighbors => neighbors.length < 1)) return null;
  for (const neighbors of graph) for (let index = neighbors.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1)); [neighbors[index], neighbors[other]] = [neighbors[other], neighbors[index]];
  }
  const root = Math.floor(random() * points.length), reached = new Set([root]), stack = [root], tree = [];
  while (stack.length) {
    const from = stack.at(-1), next = graph[from].find(id => !reached.has(id));
    if (next === undefined) { stack.pop(); continue; }
    reached.add(next); stack.push(next);
    const edge = candidates.find(item => item.a === Math.min(from, next) && item.b === Math.max(from, next));
    tree.push({ ...edge });
  }
  return reached.size === points.length ? tree : null;
}

function linePoints(a, b) {
  const count = Math.max(2, Math.ceil(distance(a, b) / SEGMENT_STEP));
  return Array.from({ length: count + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / count, y: a.y + (b.y - a.y) * i / count }));
}

function adjacency(nodes, edges) {
  const result = nodes.map(() => []);
  for (const edge of edges) { result[edge.a].push(edge.b); result[edge.b].push(edge.a); }
  return result;
}

function shortestGraphPath(graph, edges, start, finish) {
  const distances = Array(graph.length).fill(Infinity), parent = Array(graph.length).fill(null), pending = new Set(graph.map((_, id) => id));
  distances[start] = 0;
  while (pending.size) {
    let here = -1;
    for (const id of pending) if (here < 0 || distances[id] < distances[here]) here = id;
    if (here < 0 || !Number.isFinite(distances[here]) || here === finish) break;
    pending.delete(here);
    for (const next of graph[here]) {
      if (!pending.has(next)) continue;
      const edge = edges.find(item => (item.a === here && item.b === next) || (item.a === next && item.b === here));
      if (!edge) continue;
      const candidate = distances[here] + edge.length;
      if (candidate < distances[next]) { distances[next] = candidate; parent[next] = here; }
    }
  }
  if (!Number.isFinite(distances[finish])) return null;
  const result = [];
  for (let at = finish; at !== null; at = parent[at]) result.push(at);
  return result.reverse();
}

function angleOf(point) { return Math.atan2(point.y, point.x); }
function angularDistance(a, b) { return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); }

function radialPortal(point, parent) {
  const dx = point.x - parent.x, dy = point.y - parent.y, length = Math.hypot(dx, dy);
  if (length < EPSILON) return null;
  const direction = { x: dx / length, y: dy / length };
  const projection = point.x * direction.x + point.y * direction.y;
  const discriminant = projection ** 2 + RADIUS ** 2 - point.x ** 2 - point.y ** 2;
  if (discriminant <= 0) return null;
  const extent = -projection + Math.sqrt(discriminant);
  const boundary = { x: point.x + direction.x * extent, y: point.y + direction.y * extent };
  return { angle: angleOf(boundary), boundary, outside: { x: boundary.x + direction.x * 0.125, y: boundary.y + direction.y * 0.125 }, direction };
}

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2)) : 0;
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

function segmentDistance(a, b, c, d) {
  // Closest pair of 2D segments (including intersecting segments).
  const cross = (u, v) => u.x * v.y - u.y * v.x;
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = cross(r, s);
  if (Math.abs(denominator) > 1e-10) {
    const q = { x: c.x - a.x, y: c.y - a.y };
    const t = cross(q, s) / denominator, u = cross(q, r) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

function candidateCurveIsClear(candidate, existing, clearanceIndex = null) {
  const nonlocalOffset = Math.ceil(CORRIDOR_WIDTH * 2.2 / SEGMENT_STEP);
  for (let a = 0; a < candidate.points.length - 1; a++) {
    for (let b = a + nonlocalOffset; b < candidate.points.length - 1; b++) {
      if (segmentDistance(candidate.points[a], candidate.points[a + 1], candidate.points[b], candidate.points[b + 1]) < HALF_WIDTH * 1.7) return false;
    }
  }
  const sharesNode = edge => edge.a === candidate.a || edge.a === candidate.b || edge.b === candidate.a || edge.b === candidate.b;
  for (let a = 0; a < candidate.points.length - 1; a++) {
    const start = candidate.points[a], end = candidate.points[a + 1];
    const possible = clearanceIndex ? clearanceIndex.nearby(start, end)
      : existing.flatMap(edge => edge.points.slice(0, -1).map((point, index) => ({ a: point, b: edge.points[index + 1], edge })));
    for (const segment of possible) {
      // Curves joined at the same explicit node form a genuine open junction.
      if (sharesNode(segment.edge)) {
        const shared = [candidate.a, candidate.b].filter(id => id === segment.edge.a || id === segment.edge.b);
        const node = shared.map(id => candidate.a === id ? candidate.points[0] : candidate.points.at(-1));
        if (node.some(point => Math.min(distance(start, point), distance(end, point)) < 0.24
          && Math.min(distance(segment.a, point), distance(segment.b, point)) < 0.24)) continue;
      }
      if (segmentDistance(start, end, segment.a, segment.b) < CLEARANCE) return false;
    }
  }
  return true;
}

function addSpatialLoops(random, nodes, tree, candidateEdges, curved, graph, targetLoops = TARGET_RECONNECTION_LOOPS) {
  const treeDistances = nodes.map((_, source) => {
    const lengths = Array(nodes.length).fill(Infinity); lengths[source] = 0;
    const pending = [source];
    for (let index = 0; index < pending.length; index++) {
      const from = pending[index];
      for (const to of graph[from]) {
        if (Number.isFinite(lengths[to])) continue;
        const edge = tree.find(item => item.a === from && item.b === to || item.a === to && item.b === from);
        lengths[to] = lengths[from] + edge.length; pending.push(to);
      }
    }
    return lengths;
  });
  const present = new Set(tree.map(edge => edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`));
  const candidates = candidateEdges.filter(edge => {
    const key = `${edge.a}:${edge.b}`, chord = edge.length;
    if (present.has(key) || graph[edge.a].length < 2 || graph[edge.b].length < 2 || chord < 0.21 || chord > 0.82) return false;
    const alternate = treeDistances[edge.a][edge.b];
    return alternate >= 0.85 && alternate / chord >= 1.65;
  }).map(edge => ({ ...edge, chord: edge.length, order: random() }));
  // Shuffled candidate order avoids repeating a preferred spatial orientation
  // while the tree-distance floor prevents loops from becoming easy shortcuts.
  candidates.sort((a, b) => a.order - b.order);
  const loops = [];
  for (const candidate of candidates) {
    if (loops.length >= targetLoops) break;
    if (candidate.length / candidate.chord > 1.55) continue;
    const loop = { ...candidate, reconnection: true };
    loops.push(loop); graph[loop.a].push(loop.b); graph[loop.b].push(loop.a);
  }
  return loops;
}

function extensionIsClear(nodeId, continuationNeighborId, extension, edges, polylines, nodes) {
  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index], sharesNode = edge.a === nodeId || edge.b === nodeId;
    if (sharesNode && (edge.a === continuationNeighborId || edge.b === continuationNeighborId)) continue;
    const points = polylines[index];
    for (let a = 0; a < extension.length - 1; a++) for (let b = 0; b < points.length - 1; b++) {
      const extensionMidpoint = { x: (extension[a].x + extension[a + 1].x) / 2, y: (extension[a].y + extension[a + 1].y) / 2 };
      const edgeMidpoint = { x: (points[b].x + points[b + 1].x) / 2, y: (points[b].y + points[b + 1].y) / 2 };
      if (sharesNode && distance(extensionMidpoint, nodes[nodeId]) < 0.12 && distance(edgeMidpoint, nodes[nodeId]) < 0.12) continue;
      if (segmentDistance(extension[a], extension[a + 1], points[b], points[b + 1]) < CLEARANCE) return false;
    }
  }
  return true;
}

function buildSpatialIndex(edges, extensions) {
  const bins = new Map(), binSize = 0.14;
  const queryPadding = HALF_WIDTH + RENDER_STEP * 2;
  const segments = [];
  const addPolyline = (points, kind, edgeId) => {
    for (let index = 0; index < points.length - 1; index++) {
      const a = points[index], b = points[index + 1], dx = b.x - a.x, dy = b.y - a.y;
      const segment = { a, b, dx, dy, length2: dx * dx + dy * dy, kind, edgeId };
      const minX = Math.floor((Math.min(a.x, b.x) - queryPadding) / binSize), maxX = Math.floor((Math.max(a.x, b.x) + queryPadding) / binSize);
      const minY = Math.floor((Math.min(a.y, b.y) - queryPadding) / binSize), maxY = Math.floor((Math.max(a.y, b.y) + queryPadding) / binSize);
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
        const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
      }
      segments.push(segment);
    }
  };
  edges.forEach((edge, index) => addPolyline(edge.points, 'graph', index));
  extensions.forEach((item, index) => addPolyline(item.points, item.kind, index));
  return {
    segmentCount: segments.length,
    distanceTo(point, neighborBins = 0) {
      return this.distanceToXY(point.x, point.y, neighborBins);
    },
    distanceToXY(xValue, yValue, neighborBins = 0) {
      const centerX = Math.floor(xValue / binSize), centerY = Math.floor(yValue / binSize);
      let closestSquared = Infinity;
      for (let x = centerX - neighborBins; x <= centerX + neighborBins; x++) for (let y = centerY - neighborBins; y <= centerY + neighborBins; y++) {
        for (const segment of bins.get(`${x},${y}`) ?? []) closestSquared = Math.min(closestSquared, pointSegmentDistanceSquaredXY(xValue, yValue, segment));
      }
      return Math.sqrt(closestSquared);
    },
  };
}

function attachOrganicGeometryQueries(geometry, exit, spatial = buildSpatialIndex(geometry.edges, geometry.extensions)) {
  geometry.spatial = spatial;
  // The visible contour is the boundary of the UNION. Eroding each tube
  // separately creates false barriers inside broad junctions. Query the same
  // contour here, reserving the full footprint plus the contour error bound.
  const walls = buildSpatialIndex(geometry.wallPaths[0].map(points => ({ points })), geometry.boundaryPaths.map(points => ({ kind: 'rim', points })));
  geometry.wallClearance = point => walls.distanceTo(point);
  geometry.clearanceAt = point => ({
    passageDistance: spatial.distanceTo(point), wallDistance: walls.distanceTo(point),
    requiredFootprint: CENTER_CLEARANCE, contourTolerance: 0.004,
    legalCenterWidth: 2 * (geometry.legalRadius - 0.004),
  });
  geometry.isLegalPoint = (point, tolerance = 0) => {
    const radial = Math.hypot(point.x, point.y);
    if (radial > geometry.radius + Math.max(tolerance, 1e-8)) {
      const alongExit = (point.x - exit.position.x) * exit.direction.x + (point.y - exit.position.y) * exit.direction.y;
      const crossExit = Math.abs((point.x - exit.position.x) * exit.direction.y - (point.y - exit.position.y) * exit.direction.x);
      if (alongExit < -tolerance || alongExit > 0.126 + tolerance || crossExit > geometry.legalRadius + tolerance) return false;
    }
    const passageDistance = spatial.distanceTo(point);
    if (passageDistance > geometry.halfWidth + tolerance) return false;
    // Reserve the footprint from the actual union contour and the rim; broad
    // junctions no longer inherit the narrower individual-tube center limit.
    const wallClearance = walls.distanceTo(point);
    return wallClearance + tolerance >= CENTER_CLEARANCE + 0.004;

  };
  geometry.distanceToPassage = point => spatial.distanceTo(point);
  geometry.containsMazePoint = point => geometry.isLegalPoint(point);
  Object.defineProperty(geometry, 'wallSegmentCount', { configurable: true, get: () => spatial.segmentCount });
  return geometry;
}

/** Rebuilds runtime-only geometry queries after a maze is received from a worker. */
export function hydrateOrganicCircleMaze(serialized) {
  if (!serialized?.geometry?.edges || !serialized?.geometry?.extensions || !serialized?.exit) {
    throw new TypeError('Serialized Organic Circle geometry is incomplete.');
  }
  const maze = { ...serialized, geometry: { ...serialized.geometry } };
  attachOrganicGeometryQueries(maze.geometry, maze.exit);
  return maze;
}

/** Produces structured-clone-safe maze data for responsive background generation. */
export function serializeOrganicCircleMaze(maze) {
  const { geometry, ...metadata } = maze;
  return {
    ...metadata,
    geometry: {
      model: geometry.model, radius: geometry.radius, corridorWidth: geometry.corridorWidth,
      halfWidth: geometry.halfWidth, legalRadius: geometry.legalRadius,
      pencilRadius: geometry.pencilRadius, inkRadius: geometry.inkRadius,
      worldViewRadius: geometry.worldViewRadius, segmentStep: geometry.segmentStep,
      renderStep: geometry.renderStep, edges: geometry.edges, extensions: geometry.extensions,
      wallPaths: geometry.wallPaths, boundaryPaths: geometry.boundaryPaths,
    },
  };
}

// The visible corridor boundary is extracted from the same distance field
// used by collision. This replaces independently offset wall strokes, whose
// overlaps and gaps created misleading junctions on iPhone.
function makeCorridorContours(spatial) {
  const step = RENDER_STEP;
  const min = -RADIUS - step, max = RADIUS + step;
  const count = Math.ceil((max - min) / step);
  const values = new Float32Array((count + 1) * (count + 1));
  const valueAt = (x, y) => values[y * (count + 1) + x];
  for (let y = 0; y <= count; y++) for (let x = 0; x <= count; x++) {
    const nearest = spatial.distanceToXY(min + x * step, min + y * step);
    // Empty bins are safely outside the capsule union. Keep a finite capped
    // field value so marching interpolation never emits NaN coordinates.
    values[y * (count + 1) + x] = (Number.isFinite(nearest) ? nearest : HALF_WIDTH + step * 2) - HALF_WIDTH;
  }
  const segments = [];
  const interpolate = (ax, ay, bx, by, va, vb) => {
    const t = Math.max(0, Math.min(1, va / (va - vb)));
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
  };
  for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) {
    const x0 = min + x * step, x1 = x0 + step, y0 = min + y * step, y1 = y0 + step;
    const v00 = valueAt(x, y), v10 = valueAt(x + 1, y), v11 = valueAt(x + 1, y + 1), v01 = valueAt(x, y + 1);
    const crosses0 = (v00 <= 0) !== (v10 <= 0), crosses1 = (v10 <= 0) !== (v11 <= 0);
    const crosses2 = (v11 <= 0) !== (v01 <= 0), crosses3 = (v01 <= 0) !== (v00 <= 0);
    const crossingCount = Number(crosses0) + Number(crosses1) + Number(crosses2) + Number(crosses3);
    if (crossingCount === 2) {
      let first = null, second = null;
      if (crosses0) first = interpolate(x0, y0, x1, y0, v00, v10);
      if (crosses1) { const point = interpolate(x1, y0, x1, y1, v10, v11); if (first) second = point; else first = point; }
      if (crosses2) { const point = interpolate(x1, y1, x0, y1, v11, v01); if (first) second = point; else first = point; }
      if (crosses3) { const point = interpolate(x0, y1, x0, y0, v01, v00); if (first) second = point; else first = point; }
      segments.push([first, second]);
    } else if (crossingCount === 4) {
      // Resolve saddle cells using the actual distance field at their center.
      const inside = spatial.distanceToXY(min + (x + 0.5) * step, min + (y + 0.5) * step) <= HALF_WIDTH;
      const edge0 = interpolate(x0, y0, x1, y0, v00, v10);
      const edge1 = interpolate(x1, y0, x1, y1, v10, v11);
      const edge2 = interpolate(x1, y1, x0, y1, v11, v01);
      const edge3 = interpolate(x0, y1, x0, y0, v01, v00);
      if (inside) segments.push([edge0, edge1], [edge2, edge3]);
      else segments.push([edge0, edge3], [edge1, edge2]);
    }
  }
  // The circular rim is drawn separately with portal gaps. Trim corridor
  // contours at the rim so they meet, rather than painting outside the maze.
  const clipped = [];
  for (const [a, b] of segments) {
    const ra = Math.hypot(a.x, a.y), rb = Math.hypot(b.x, b.y);
    if (ra <= RADIUS && rb <= RADIUS) clipped.push([a, b]);
    else if ((ra <= RADIUS) !== (rb <= RADIUS)) {
      let low = 0, high = 1;
      for (let i = 0; i < 18; i++) {
        const t = (low + high) / 2, p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if ((Math.hypot(p.x, p.y) <= RADIUS) === (ra <= RADIUS)) low = t; else high = t;
      }
      const t = (low + high) / 2, edge = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      clipped.push(ra <= RADIUS ? [a, edge] : [edge, b]);
    }
  }
  return clipped;
}

function contourPath(segments) {
  return segments.map(([a, b]) => {
    const first = organicPointToSvg(a), second = organicPointToSvg(b);
    return `M${first.x.toFixed(2)},${first.y.toFixed(2)}L${second.x.toFixed(2)},${second.y.toFixed(2)}`;
  }).join('');
}

function makeBoundaryPaths(portals) {
  const sorted = portals.map(portal => portal.angle).sort((a, b) => a - b);
  const gap = HALF_WIDTH / RADIUS * 1.35;
  const paths = [];
  for (let index = 0; index < sorted.length; index++) {
    const start = sorted[index] + gap;
    const end = (sorted[(index + 1) % sorted.length] - gap) + (index === sorted.length - 1 ? Math.PI * 2 : 0);
    const count = Math.max(2, Math.ceil((end - start) * RADIUS / RENDER_STEP));
    paths.push(Array.from({ length: count + 1 }, (_, step) => {
      const angle = start + (end - start) * step / count;
      return { x: RADIUS * Math.cos(angle), y: RADIUS * Math.sin(angle) };
    }));
  }
  return paths;
}

function qualityFor(path, graph, nodes, routeEdges, allEdges) {
  const routeSet = new Set(path);
  const alternativeDepth = (origin, next) => {
    const pending = [[next, 0]], visited = new Set([origin]); let depth = 0;
    while (pending.length) {
      const [node, length] = pending.pop();
      if (visited.has(node)) continue;
      visited.add(node); depth = Math.max(depth, length);
      for (const to of graph[node]) if (!visited.has(to)) {
        const edge = allEdges.find(item => item.a === node && item.b === to || item.b === node && item.a === to);
        const total = length + edge.length;
        if (routeSet.has(to)) depth = Math.max(depth, total);
        else pending.push([to, total]);
      }
    }
    const initial = allEdges.find(item => item.a === origin && item.b === next || item.b === origin && item.a === next);
    return depth + initial.length;
  };
  const decisions = path.slice(1, -1).filter((node, index) => graph[node].some(next => next !== path[index] && next !== path[index + 2] && alternativeDepth(node, next) >= 0.38)).length;
  const rawJunctions = path.slice(1, -1).filter(node => graph[node].length >= 3).length;
  const routeNodes = new Set(path), visited = new Set(routeNodes), branches = [];
  for (let node = 0; node < graph.length; node++) {
    if (visited.has(node)) continue;
    const component = [], queue = [node]; visited.add(node);
    for (let index = 0; index < queue.length; index++) {
      const here = queue[index]; component.push(here);
      for (const next of graph[here]) if (!visited.has(next)) { visited.add(next); queue.push(next); }
    }
    const members = new Set(component);
    const length = allEdges.filter(edge => members.has(edge.a) || members.has(edge.b))
      .filter(edge => (members.has(edge.a) || routeNodes.has(edge.a)) && (members.has(edge.b) || routeNodes.has(edge.b)))
      .reduce((sum, edge) => sum + edge.length, 0);
    branches.push({ length, nodes: component.length });
  }
  branches.sort((a, b) => b.length - a.length);
  return {
    solutionLength: routeEdges.reduce((sum, id) => sum + allEdges[id].length, 0),
    meaningfulDecisions: decisions,
    routeJunctions: rawJunctions,
    branchCount: branches.length,
    optionalBranchLengths: branches.map(branch => branch.length),
    optionalBranchNodeCounts: branches.map(branch => branch.nodes),
    largestOptionalBranch: branches[0]?.length ?? 0,
    deadEnds: graph.filter(neighbors => neighbors.length === 1).length,
  };
}

function generateCandidate(seed, attempt, selectionMode = 'qa-prototype') {
  const random = createOrganicRandom((Number(seed) + Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  let nodes;
  try { nodes = sampleDisk(random); } catch { return { rejected: 'point-spacing' }; }
  const spatialEdges = makeSafeSpatialNetwork(nodes);
  if (!spatialEdges) return { rejected: 'spatial-graph' };
  const tree = makeOrganicTree(nodes, spatialEdges, random);
  if (!tree) return { rejected: 'spatial-tree' };
  const graph = adjacency(nodes, tree);
  const curved = tree;
  const reconnects = addSpatialLoops(random, nodes, tree, spatialEdges, curved, graph);
  if (reconnects.length < TARGET_RECONNECTION_LOOPS) return { rejected: `insufficient-safe-reconnections-${reconnects.length}` };
  const allCurves = flowCurves(nodes, [...curved, ...reconnects], graph);
  const junctionAngles = [];
  for (let node = 0; node < nodes.length; node++) {
    const arms = allCurves.filter(edge => edge.a === node || edge.b === node).map(edge => {
      const points = edge.a === node ? edge.points : [...edge.points].reverse();
      const point = points.find(point => distance(point, nodes[node]) >= 0.04) ?? points.at(-1);
      return Math.atan2(point.y - nodes[node].y, point.x - nodes[node].x);
    });
    for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) junctionAngles.push(angularDistance(arms[a], arms[b]));
  }
  if (Math.min(...junctionAngles) < Math.PI / 2) return { rejected: 'acute-junction' };
  const clearanceIndex = createCurveClearanceIndex();
  for (const edge of allCurves) {
    if (!candidateCurveIsClear(edge, [], clearanceIndex)) return { rejected: 'flow-clearance' };
    clearanceIndex.add(edge);
  }
  const mazeEdges = allCurves;

  const entrancePortals = [];
  const exitPortals = [];
  const allCurvePolylines = allCurves.map(edge => edge.points);
  for (let nodeId = 0; nodeId < graph.length; nodeId++) {
    for (const neighborId of graph[nodeId].length === 1 ? graph[nodeId] : []) {
      const entrance = radialPortal(nodes[nodeId], { x: nodes[nodeId].x * 0.9, y: nodes[nodeId].y * 0.9 });
      if (!entrance) continue;
      const points = linePoints(nodes[nodeId], entrance.boundary);
      if (extensionIsClear(nodeId, neighborId, points, allCurves, allCurvePolylines, nodes)) entrancePortals.push({ nodeId, ...entrance, points });
    }
    if (graph[nodeId].length === 1) {
      const exit = radialPortal(nodes[nodeId], { x: nodes[nodeId].x * 0.9, y: nodes[nodeId].y * 0.9 });
      if (!exit) continue;
      const points = linePoints(nodes[nodeId], exit.boundary);
      if (extensionIsClear(nodeId, graph[nodeId][0], points, allCurves, allCurvePolylines, nodes)) exitPortals.push({ nodeId, ...exit, points });
    }
  }
  const pairs = [];
  for (const entrance of entrancePortals) for (const exit of exitPortals) {
    if (entrance.nodeId === exit.nodeId || angularDistance(entrance.angle, exit.angle) < 1.9) continue;
    let portalClear = true;
    for (let a = 0; a < entrance.points.length - 1 && portalClear; a++) for (let b = 0; b < exit.points.length - 1; b++) {
      if (segmentDistance(entrance.points[a], entrance.points[a + 1], exit.points[b], exit.points[b + 1]) < CLEARANCE) { portalClear = false; break; }
    }
    if (!portalClear) continue;
    const path = shortestGraphPath(graph, mazeEdges, entrance.nodeId, exit.nodeId);
    const routeEdges = [];
    for (let index = 1; index < path.length; index++) routeEdges.push(mazeEdges.findIndex(edge => (edge.a === path[index - 1] && edge.b === path[index]) || (edge.b === path[index - 1] && edge.a === path[index])));
    const quality = qualityFor(path, graph, nodes, routeEdges, mazeEdges);
    const routePoints = routeEdges.flatMap(id => mazeEdges[id].points);
    const quadrants = new Set(routePoints.map(point => Number(point.x >= 0) + 2 * Number(point.y >= 0)));
    quality.routeQuadrants = quadrants.size;
    quality.perimeterRouteFraction = routePoints.filter(point => Math.hypot(point.x, point.y) > 0.74).length / routePoints.length;
    if (quality.routeQuadrants < 3 || quality.perimeterRouteFraction > 0.5) continue;
    if (quality.solutionLength < MIN_SOLUTION_LENGTH || quality.meaningfulDecisions < MIN_ROUTE_DECISIONS
      || quality.branchCount < 2 || quality.largestOptionalBranch < 0.52) continue;
    const score = quality.meaningfulDecisions * 2 + Math.min(quality.solutionLength, 5) * 0.7
      + Math.min(quality.largestOptionalBranch, 3) * 0.5 + Math.min(quality.branchCount, 10) * 0.2;
    pairs.push({ entrance, exit, path, routeEdges, quality, score });
  }
  if (!pairs.length) return { rejected: 'portal-or-route-quality' };
  pairs.sort((a, b) => b.score - a.score);
  // Keep quality high while allowing several near-best endpoint choices so
  // repeated seeds do not force a single entrance/exit arrangement.
  const nearBest = pairs.filter(pair => pair.score >= pairs[0].score * 0.88);
  const chosen = nearBest[Math.floor(random() * nearBest.length)];
  const extensions = [
    { kind: 'entrance', points: chosen.entrance.points },
    { kind: 'exit', points: [...chosen.exit.points, ...linePoints(chosen.exit.boundary, chosen.exit.outside).slice(1)] },
  ];
  const geometryEdges = [...allCurves, ...extensions.map((extension, index) => ({
    a: index === 0 ? 'entrance' : 'exit', b: index === 0 ? chosen.entrance.nodeId : chosen.exit.nodeId,
    points: extension.points, length: extension.points.slice(1).reduce((sum, point, i) => sum + distance(point, extension.points[i]), 0),
  }))];
  const spatial = buildSpatialIndex(allCurves, extensions);
  const corridorContours = makeCorridorContours(spatial);
  const wallPaths = [corridorContours];
  const entrance = { position: chosen.entrance.boundary, angle: chosen.entrance.angle, edge: 'circle' };
  const exit = { position: chosen.exit.boundary, angle: chosen.exit.angle, direction: chosen.exit.direction, outside: chosen.exit.outside, edge: 'circle' };
  const start = { x: chosen.entrance.boundary.x - chosen.entrance.direction.x * 0.018, y: chosen.entrance.boundary.y - chosen.entrance.direction.y * 0.018 };
  const geometry = attachOrganicGeometryQueries({
    model: 'union-of-curved-polyline-corridors',
    radius: RADIUS, corridorWidth: CORRIDOR_WIDTH, halfWidth: HALF_WIDTH,
    legalRadius: LEGAL_RADIUS, pencilRadius: PENCIL_RADIUS, inkRadius: INK_RADIUS,
    worldViewRadius: WORLD_VIEW_RADIUS, segmentStep: SEGMENT_STEP, renderStep: RENDER_STEP,
    edges: allCurves, extensions, wallPaths, boundaryPaths: makeBoundaryPaths([entrance, exit]),
  }, exit, spatial);
  const portalLength = chosen.entrance.points.slice(1).reduce((sum, point, i) => sum + distance(point, chosen.entrance.points[i]), 0)
    + chosen.exit.points.slice(1).reduce((sum, point, i) => sum + distance(point, chosen.exit.points[i]), 0);
  let minimumCenterlineWallClearance = Infinity;
  for (const edge of allCurves) for (let index = 0; index < edge.points.length; index++) {
    const point = edge.points[index];
    minimumCenterlineWallClearance = Math.min(minimumCenterlineWallClearance, geometry.wallClearance(point));
    if (index > 0 && index < edge.points.length - 1) {
      const a = edge.points[index-1], b = edge.points[index+1], length = distance(a,b);
      for (const sign of [-1,1]) if (!geometry.isLegalPoint({ x: point.x-sign*(b.y-a.y)/length*0.02, y:point.y+sign*(b.x-a.x)/length*0.02 })) return { rejected: 'usable-corridor-clearance' };
    }
  }
  if (minimumCenterlineWallClearance < CENTER_CLEARANCE + 0.024) return { rejected: 'rim-footprint-clearance' };
  const quality = { ...chosen.quality, minimumCenterlineWallClearance, solutionLength: chosen.quality.solutionLength + portalLength,
    minimumCorridorClearance: CLEARANCE, minimumJunctionAngle: Math.min(...junctionAngles), usableCenterWidth: 2 * (LEGAL_RADIUS - 0.004), cycleRank: TARGET_RECONNECTION_LOOPS, exitInternalDegree: 1, exitGatedCells: 0 };
  const geometryFingerprint = fingerprint(JSON.stringify({ nodes: nodes.map(pointKey), edges: allCurves.map(edge => [edge.a, edge.b, edge.curvature.toFixed(5), edge.firstBend?.toFixed(5), edge.secondBend?.toFixed(5)]), entrance: chosen.entrance.nodeId, exit: chosen.exit.nodeId }));
  const curveLengths = allCurves.map(edge => edge.points.slice(1).reduce((sum, point, i) => sum + distance(point, edge.points[i]), 0));
  const qaPrototype = selectionMode === 'qa-prototype';
  return {
    mazeFormat: 'organic', shapeId: qaPrototype ? 'organic-circle' : 'circle', shapeName: qaPrototype ? 'Organic Circle' : 'Circle', selectionMode,
    seed: Number(seed) >>> 0, attempt: attempt + 1, width: null, height: null, cells: [], mask: null,
    layoutFingerprint: geometryFingerprint,
    nodes: nodes.map((point, id) => ({ id, ...copy(point), degree: graph[id].length })),
    edges: geometryEdges.map((edge, id) => ({ id, a: edge.a, b: edge.b, points: edge.points.map(copy), length: edge.length ?? curveLengths[id] })),
    graph, solutionNodePath: chosen.path, solutionEdgePath: chosen.routeEdges,
    start, entrance, end: exit.position, exit,
    geometry,
    quality, generationAttempts: attempt + 1, generationDurationMs: 0,
    unitsPerSecond: 0.42,
  };
}

/** A bounded seeded search rejects poor or unsafe geometry. QA keeps a distinct internal identity. */
export function createOrganicCircleMaze({ seed = 1, maxAttempts = 96, selectionMode = 'qa-prototype' } = {}) {
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('Organic maze seed and retry budget must be integers.');
  if (!['chosen', 'surprise', 'qa-prototype'].includes(selectionMode)) throw new TypeError('Organic Circle selection mode must be chosen, surprise, or qa-prototype.');
  const started = globalThis.performance?.now?.() ?? Date.now();
  const rejected = {};
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const maze = generateCandidate(seed, attempt, selectionMode);
    if (maze?.rejected) { rejected[maze.rejected] = (rejected[maze.rejected] ?? 0) + 1; continue; }
    if (!maze) continue;
    maze.generationRejections = { ...rejected };
    maze.generationDurationMs = (globalThis.performance?.now?.() ?? Date.now()) - started;
    return maze;
  }
  throw new Error(`Organic Circle seed ${seed} did not meet geometry and route quality limits in ${maxAttempts} attempts (${JSON.stringify(rejected)}).`);
}

/** Async counterpart used by QA UI; yields between rejected candidates to keep input responsive. */
export async function createOrganicCircleMazeAsync({ seed = 1, maxAttempts = 96, selectionMode = 'qa-prototype', yieldControl = () => new Promise(resolve => setTimeout(resolve, 0)) } = {}) {
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('Organic maze seed and retry budget must be integers.');
  if (!['chosen', 'surprise', 'qa-prototype'].includes(selectionMode)) throw new TypeError('Organic Circle selection mode must be chosen, surprise, or qa-prototype.');
  const started = globalThis.performance?.now?.() ?? Date.now();
  const rejected = {};
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const maze = generateCandidate(seed, attempt, selectionMode);
    if (maze && !maze.rejected) {
      maze.generationRejections = { ...rejected };
      maze.generationDurationMs = (globalThis.performance?.now?.() ?? Date.now()) - started;
      return maze;
    }
    if (maze?.rejected) rejected[maze.rejected] = (rejected[maze.rejected] ?? 0) + 1;
    if (attempt + 1 < maxAttempts) await yieldControl();
  }
  throw new Error(`Organic Circle seed ${seed} did not meet geometry and route quality limits in ${maxAttempts} attempts (${JSON.stringify(rejected)}).`);
}

export function organicPointToSvg(point, size = 400) {
  const scale = size / (2 * WORLD_VIEW_RADIUS);
  return { x: (point.x + WORLD_VIEW_RADIUS) * scale, y: (point.y + WORLD_VIEW_RADIUS) * scale };
}

export function organicPathD(points, map = organicPointToSvg) {
  return points.map((point, index) => {
    const mapped = map(point);
    return `${index ? 'L' : 'M'}${mapped.x.toFixed(2)},${mapped.y.toFixed(2)}`;
  }).join(' ');
}

export function organicWallGeometry(maze) {
  if (maze.geometry.svgWallPaths && maze.geometry.svgBoundaryPaths) {
    return {
      boundaries: [...maze.geometry.svgBoundaryPaths], walls: [...maze.geometry.svgWallPaths],
      entrance: organicPointToSvg(maze.entrance.position), exit: organicPointToSvg(maze.exit.position), start: organicPointToSvg(maze.start),
    };
  }
  return {
    boundaries: maze.geometry.boundaryPaths.map(path => organicPathD(path)),
    walls: [contourPath(maze.geometry.wallPaths[0])],
    entrance: organicPointToSvg(maze.entrance.position),
    exit: organicPointToSvg(maze.exit.position),
    start: organicPointToSvg(maze.start),
  };
}

/** Reconstructs the exact accepted centerline solution, including both portal connectors. */
export function getOrganicSolutionPolyline(maze) {
  const result = [copy(maze.start)];
  const entranceExtension = maze.geometry.extensions.find(item => item.kind === 'entrance').points;
  for (const point of [...entranceExtension].reverse().slice(1)) result.push(copy(point));
  for (let index = 1; index < maze.solutionNodePath.length; index++) {
    const from = maze.solutionNodePath[index - 1], to = maze.solutionNodePath[index];
    const edgeId = maze.solutionEdgePath[index - 1], edge = maze.edges[edgeId];
    const points = edge.a === from ? edge.points : [...edge.points].reverse();
    for (const point of points.slice(1)) result.push(copy(point));
  }
  const exitExtension = maze.geometry.extensions.find(item => item.kind === 'exit').points;
  for (const point of exitExtension.slice(1)) result.push(copy(point));
  return result;
}

/** Structural and geometric checks used by the deterministic prototype audit. */
export function validateOrganicMaze(maze) {
  if (maze?.mazeFormat !== 'organic' || !['organic-circle', 'circle'].includes(maze.shapeId) || !maze.geometry || !maze.nodes?.length || !maze.edges?.length) return false;
  if (maze.nodes.length !== INTERIOR_NODE_COUNT || maze.graph.length !== maze.nodes.length || maze.graph.some(neighbors => neighbors.length > 3)) return false;
  if (maze.graph.some(neighbors => neighbors.some(id => !Number.isInteger(id) || !maze.nodes[id]))) return false;
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  const internalEdgeCount = maze.edges.length - 2; // Exclude entrance and exit portal connectors.
  if (reached.size !== maze.nodes.length || internalEdgeCount !== maze.graph.reduce((sum, neighbors) => sum + neighbors.length, 0) / 2 || internalEdgeCount - maze.nodes.length + 1 !== TARGET_RECONNECTION_LOOPS) return false;
  for (let node = 0; node < maze.graph.length; node++) {
    if (new Set(maze.graph[node]).size !== maze.graph[node].length) return false;
    for (const neighbor of maze.graph[node]) if (!maze.graph[neighbor]?.includes(node)) return false;
  }
  const graphEdgePairs = new Set();
  const clearanceIndex = createCurveClearanceIndex();
  for (const edge of maze.geometry.edges) {
    if (!Number.isInteger(edge.a) || !Number.isInteger(edge.b) || !Array.isArray(edge.points) || edge.points.length < 2) return false;
    const key = edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`;
    if (graphEdgePairs.has(key) || !maze.graph[edge.a]?.includes(edge.b) || !maze.graph[edge.b]?.includes(edge.a)) return false;
    graphEdgePairs.add(key);
    if (!candidateCurveIsClear(edge, [], clearanceIndex)) return false;
    clearanceIndex.add(edge);
    for (let index = 0; index < edge.points.length; index += Math.max(1, Math.floor(edge.points.length / 12))) {
      if (!maze.geometry.isLegalPoint(edge.points[index], 0.001)) return false;
    }
  }
  if (maze.solutionNodePath.length < 2 || maze.solutionEdgePath.length !== maze.solutionNodePath.length - 1) return false;
  if (maze.graph[maze.solutionNodePath.at(-1)].length !== 1) return false;
  if (!maze.geometry.isLegalPoint(maze.start) || maze.quality.exitInternalDegree !== 1 || maze.quality.exitGatedCells !== 0) return false;
  const solution = getOrganicSolutionPolyline(maze);
  if (solution.length < 3 || solution.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return false;
  if (!maze.geometry.wallPaths?.[0]?.length || maze.geometry.wallPaths[0].some(segment => segment.length !== 2 || segment.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y)))) return false;
  return maze.quality.solutionLength >= MIN_SOLUTION_LENGTH && maze.quality.meaningfulDecisions >= MIN_ROUTE_DECISIONS
    && maze.quality.branchCount >= 2 && maze.quality.largestOptionalBranch >= 0.52;
}

export const ORGANIC_CIRCLE_CONSTANTS = Object.freeze({
  radius: RADIUS, corridorWidth: CORRIDOR_WIDTH, halfWidth: HALF_WIDTH,
  segmentStep: SEGMENT_STEP, renderStep: RENDER_STEP, minimumClearance: CLEARANCE,
  pencilRadius: PENCIL_RADIUS, inkRadius: INK_RADIUS, legalRadius: LEGAL_RADIUS,
  viewRadius: WORLD_VIEW_RADIUS, unitsPerSecond: 0.42,
  interiorNodeCount: INTERIOR_NODE_COUNT, targetReconnectionLoops: TARGET_RECONNECTION_LOOPS,
  minimumSolutionLength: MIN_SOLUTION_LENGTH, minimumRouteDecisions: MIN_ROUTE_DECISIONS, minimumUsableCenterWidth: 2 * (LEGAL_RADIUS - 0.004), minimumEndpointAngle: 1.9,
});
