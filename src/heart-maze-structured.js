import { createPolarRandom, POLAR_CIRCLE_CONSTANTS } from './polar-maze.js';

// A curvilinear cell mesh follows a canonical heart contour. Logical edges are
// shared walls; selected edges are cut into doorways, as in the accepted polar
// Circle backend. This keeps free space broad and makes walls authoritative.
const MODEL = 'heart-wall-first-offset-maze-v1';
const VIEW_RADIUS = 1.16;
const CENTER = Object.freeze({ x: 0, y: 0.10 });
// Contours are sampled from a Euclidean distance field. The open bands between
// consecutive levels are each 0.15 world units wide; they are not scaled copies
// of the outside silhouette. Narrower inner space uses fewer sectors.
const BAND_BOUNDARIES = Object.freeze([0.15, 0.30]);
const OFFSET_LEVELS = Object.freeze([0, 0.075, 0.15, 0.225, 0.30]);
const RING_CENTERS = Object.freeze([0.075, 0.225]);
const RING_SECTORS = Object.freeze([12, 12]);
const PI2 = Math.PI * 2;
// Use a coarser inner band for center clearance. The outer walls also fall
// between the heart's sharp notch and tip axes.
const RING_OFFSETS = Object.freeze([0, 0]);
const OUTSIDE_DISTANCE = 0.06;
const PORTAL_HALF_WIDTH = 0.12;
const OPENING_WIDTH = 0.20;
const OUTER_WALL_HALF_WIDTH = 2.8 / (400 / (2 * VIEW_RADIUS)) / 2;
// The Circle's exported wallHalfWidth is the max of its internal and rim
// strokes. Heart uses each visible stroke's own width, matching the SVG.
const INTERNAL_WALL_HALF_WIDTH = 2.15 / (400 / (2 * VIEW_RADIUS)) / 2;
const MARKER_RADIUS = POLAR_CIRCLE_CONSTANTS.pencilOuterRadius;
const INK_RADIUS = POLAR_CIRCLE_CONSTANTS.inkRadius;
const WALL_GEOMETRY_MARGIN = 0.00018;
const REQUIRED_INTERNAL_CLEARANCE = Math.max(MARKER_RADIUS, INK_RADIUS)
  + INTERNAL_WALL_HALF_WIDTH + WALL_GEOMETRY_MARGIN;
const REQUIRED_OUTER_CLEARANCE = Math.max(MARKER_RADIUS, INK_RADIUS)
  + OUTER_WALL_HALF_WIDTH + WALL_GEOMETRY_MARGIN;
const POLYGON_Y_STEP = 0.005;
const POLYGON_Y_MIN = -0.8;
const POLYGON_Y_BINS = Math.ceil(1.6 / POLYGON_Y_STEP);
const MAX_ATTEMPTS = 64;
const QUALITY_MIN_DECISIONS = 4;
const TARGET_CYCLE_RANK = 3;
const GRID_SAMPLE_STEP = 0.008;
const INDEX_BIN_SIZE = 0.10;
const polygonYIndexes = new WeakMap();
const OFFSET_RAY_COUNT = 2048;

const copy = point => ({ x: point.x, y: point.y });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const wrap = angle => ((angle % PI2) + PI2) % PI2;

function fingerprint(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const HEART_SEGMENTS = Object.freeze([
  [{ x: 0, y: -0.40 }, { x: 0.12, y: -0.60 }, { x: 0.24, y: -0.68 }, { x: 0.45, y: -0.68 }],
  [{ x: 0.45, y: -0.68 }, { x: 0.76, y: -0.69 }, { x: 0.99, y: -0.55 }, { x: 0.96, y: -0.30 }],
  [{ x: 0.96, y: -0.30 }, { x: 0.97, y: -0.02 }, { x: 0.80, y: 0.30 }, { x: 0.55, y: 0.48 }],
  [{ x: 0.55, y: 0.48 }, { x: 0.34, y: 0.67 }, { x: 0.12, y: 0.83 }, { x: 0, y: 0.86 }],
  [{ x: 0, y: 0.86 }, { x: -0.12, y: 0.83 }, { x: -0.34, y: 0.67 }, { x: -0.55, y: 0.48 }],
  [{ x: -0.55, y: 0.48 }, { x: -0.80, y: 0.30 }, { x: -0.97, y: -0.02 }, { x: -0.96, y: -0.30 }],
  [{ x: -0.96, y: -0.30 }, { x: -0.99, y: -0.55 }, { x: -0.76, y: -0.69 }, { x: -0.45, y: -0.68 }],
  [{ x: -0.45, y: -0.68 }, { x: -0.24, y: -0.68 }, { x: -0.12, y: -0.60 }, { x: 0, y: -0.40 }],
]);

function cubicPoint(segment, t) {
  const [a, b, c, d] = segment, s = 1 - t;
  return { x: s ** 3 * a.x + 3 * s ** 2 * t * b.x + 3 * s * t ** 2 * c.x + t ** 3 * d.x,
    y: s ** 3 * a.y + 3 * s ** 2 * t * b.y + 3 * s * t ** 2 * c.y + t ** 3 * d.y };
}

/** Proportionate heart: round lobes, restrained notch, full lower body, short tip. */
export function heartBoundaryPoint(t) {
  const value = wrap(t) / PI2 * HEART_SEGMENTS.length, index = Math.floor(value);
  return cubicPoint(HEART_SEGMENTS[index], value - index);
}

function boundarySamples(count = 2048) { return Array.from({ length: count }, (_, i) => heartBoundaryPoint(PI2 * i / count)); }
const OUTER_POLYGON = boundarySamples();

function createRayTable(count = 8192) {
  const table = []; let previous = -Math.PI / 2;
  for (let index = 0; index <= count; index++) {
    const t = PI2 * index / count, point = heartBoundaryPoint(t);
    let angle = Math.atan2(point.y - CENTER.y, point.x - CENTER.x);
    while (angle < previous - 1e-10) angle += PI2;
    table.push({ t, angle, radius: distance(point, CENTER) }); previous = angle;
  }
  return table;
}

const RAY_TABLE = createRayTable();
const RAY_START_ANGLE = RAY_TABLE[0].angle;

function boundaryRay(angle) {
  let target = RAY_START_ANGLE + ((angle - RAY_START_ANGLE) % PI2 + PI2) % PI2;
  let low = 0, high = RAY_TABLE.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (RAY_TABLE[middle].angle < target) low = middle; else high = middle;
  }
  const a = RAY_TABLE[low], b = RAY_TABLE[high], fraction = (target - a.angle) / Math.max(1e-12, b.angle - a.angle);
  const t = a.t + (b.t - a.t) * fraction, point = heartBoundaryPoint(t);
  return { t, point, radius: distance(point, CENTER), angle: target };
}


function pointInPolygon(point, polygon = OUTER_POLYGON) {
  let yIndex = polygonYIndexes.get(polygon);
  if (!yIndex) {
    yIndex = Array.from({ length: POLYGON_Y_BINS }, () => []);
    for (let index = 0; index < polygon.length; index++) {
      const a = polygon[index], b = polygon[(index + 1) % polygon.length];
      const first = Math.max(0, Math.floor((Math.min(a.y, b.y) - POLYGON_Y_MIN) / POLYGON_Y_STEP) - 1);
      const last = Math.min(POLYGON_Y_BINS - 1, Math.floor((Math.max(a.y, b.y) - POLYGON_Y_MIN) / POLYGON_Y_STEP) + 1);
      for (let bin = first; bin <= last; bin++) yIndex[bin].push([a, b]);
    }
    polygonYIndexes.set(polygon, yIndex);
  }
  if (point.y < POLYGON_Y_MIN || point.y > POLYGON_Y_MIN + POLYGON_Y_BINS * POLYGON_Y_STEP) return false;
  const bin = Math.max(0, Math.min(POLYGON_Y_BINS - 1, Math.floor((point.y - POLYGON_Y_MIN) / POLYGON_Y_STEP)));
  let inside = false;
  for (const [a, b] of yIndex[bin]) {
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function pointSegmentDistanceSquared(point, segment) {
  const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / length2)) : 0;
  const x = point.x - segment.a.x - dx * t, y = point.y - segment.a.y - dy * t;
  return x * x + y * y;
}

const OUTER_SEGMENTS = OUTER_POLYGON.map((a, index) => ({ a, b: OUTER_POLYGON[(index + 1) % OUTER_POLYGON.length] }));
const OUTER_SEGMENT_BINS = new Map();
for (let id = 0; id < OUTER_SEGMENTS.length; id++) {
  const { a, b } = OUTER_SEGMENTS[id];
  const minX = Math.floor(Math.min(a.x, b.x) / INDEX_BIN_SIZE), maxX = Math.floor(Math.max(a.x, b.x) / INDEX_BIN_SIZE);
  const minY = Math.floor(Math.min(a.y, b.y) / INDEX_BIN_SIZE), maxY = Math.floor(Math.max(a.y, b.y) / INDEX_BIN_SIZE);
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
    const key = `${x},${y}`;
    if (!OUTER_SEGMENT_BINS.has(key)) OUTER_SEGMENT_BINS.set(key, []);
    OUTER_SEGMENT_BINS.get(key).push(id);
  }
}

function distanceToOuterBoundary(point) {
  let radius = INDEX_BIN_SIZE * 1.25;
  while (radius <= 2) {
    const candidates = new Set();
    const minX = Math.floor((point.x - radius) / INDEX_BIN_SIZE), maxX = Math.floor((point.x + radius) / INDEX_BIN_SIZE);
    const minY = Math.floor((point.y - radius) / INDEX_BIN_SIZE), maxY = Math.floor((point.y + radius) / INDEX_BIN_SIZE);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++)
      for (const id of OUTER_SEGMENT_BINS.get(`${x},${y}`) ?? []) candidates.add(id);
    let best = Infinity;
    for (const id of candidates) best = Math.min(best, pointSegmentDistanceSquared(point, OUTER_SEGMENTS[id]));
    if (best <= radius * radius) return Math.sqrt(best);
    radius *= 2;
  }
  return Infinity;
}

function buildOffsetRadii() {
  const levels = OFFSET_LEVELS.map(() => new Float32Array(OFFSET_RAY_COUNT + 1));
  const centerClearance = distanceToOuterBoundary(CENTER);
  if (centerClearance <= BAND_BOUNDARIES.at(-1)) throw new Error('Heart center cannot support the selected constant-width offset bands.');
  for (let index = 0; index <= OFFSET_RAY_COUNT; index++) {
    const angle = PI2 * index / OFFSET_RAY_COUNT, boundary = boundaryRay(angle), ux = Math.cos(angle), uy = Math.sin(angle);
    levels[0][index] = boundary.radius;
    for (let level = 1; level < OFFSET_LEVELS.length; level++) {
      const inset = OFFSET_LEVELS[level];
      let low = 0, high = boundary.radius;
      for (let iteration = 0; iteration < 18; iteration++) {
        const radius = (low + high) / 2;
        const clearance = distanceToOuterBoundary({ x: CENTER.x + ux * radius, y: CENTER.y + uy * radius });
        if (clearance >= inset) low = radius; else high = radius;
      }
      levels[level][index] = (low + high) / 2;
    }
  }
  return levels;
}

const OFFSET_RADII = buildOffsetRadii();

function radiusForInset(angle, inset) {
  const normalized = wrap(angle), index = normalized / PI2 * OFFSET_RAY_COUNT;
  const lowAngle = Math.floor(index), fraction = index - lowAngle;
  const atAngle = level => OFFSET_RADII[level][lowAngle] * (1 - fraction) + OFFSET_RADII[level][lowAngle + 1] * fraction;
  const upperLevel = Math.max(1, OFFSET_LEVELS.findIndex(value => value >= inset));
  if (inset <= 0) return atAngle(0);
  const lowerLevel = upperLevel - 1, lowInset = OFFSET_LEVELS[lowerLevel], highInset = OFFSET_LEVELS[upperLevel];
  const t = Math.max(0, Math.min(1, (inset - lowInset) / (highInset - lowInset)));
  return atAngle(lowerLevel) * (1 - t) + atAngle(upperLevel) * t;
}

function offsetPoint(angle, inset = 0) {
  const radius = radiusForInset(angle, inset);
  return { x: CENTER.x + Math.cos(angle) * radius, y: CENTER.y + Math.sin(angle) * radius };
}

function buildSegmentIndex(segments) {
  const bins = new Map();
  for (const segment of segments) {
    const minX = Math.floor((Math.min(segment.a.x, segment.b.x) - segment.queryPadding) / INDEX_BIN_SIZE);
    const maxX = Math.floor((Math.max(segment.a.x, segment.b.x) + segment.queryPadding) / INDEX_BIN_SIZE);
    const minY = Math.floor((Math.min(segment.a.y, segment.b.y) - segment.queryPadding) / INDEX_BIN_SIZE);
    const maxY = Math.floor((Math.max(segment.a.y, segment.b.y) + segment.queryPadding) / INDEX_BIN_SIZE);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
    }
  }
  return {
    segments,
    hasClearance(point, markerRadius = MARKER_RADIUS, tolerance = 0) {
      const threshold = markerRadius - tolerance;
      const searchRadius = Math.max(0, threshold + OUTER_WALL_HALF_WIDTH + WALL_GEOMETRY_MARGIN);
      const minX = Math.floor((point.x - searchRadius) / INDEX_BIN_SIZE), maxX = Math.floor((point.x + searchRadius) / INDEX_BIN_SIZE);
      const minY = Math.floor((point.y - searchRadius) / INDEX_BIN_SIZE), maxY = Math.floor((point.y + searchRadius) / INDEX_BIN_SIZE);
      const seen = new Set();
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
        if (seen.has(segment)) continue;
        seen.add(segment);
        const requiredCenterDistance = threshold + segment.wallHalfWidth + segment.geometryMargin;
        if (requiredCenterDistance > 0 && pointSegmentDistanceSquared(point, segment) < requiredCenterDistance ** 2) return false;
      }
      return true;
    },
    nearestSurface(point, radius = 0.22) {
      const minX = Math.floor((point.x - radius) / INDEX_BIN_SIZE), maxX = Math.floor((point.x + radius) / INDEX_BIN_SIZE);
      const minY = Math.floor((point.y - radius) / INDEX_BIN_SIZE), maxY = Math.floor((point.y + radius) / INDEX_BIN_SIZE);
      let best = Infinity, result = null; const seen = new Set();
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
        if (seen.has(segment)) continue;
        seen.add(segment);
        const centerDistance = Math.sqrt(pointSegmentDistanceSquared(point, segment));
        const surfaceDistance = centerDistance - segment.wallHalfWidth;
        const effectiveSurfaceClearance = surfaceDistance - segment.geometryMargin;
        if (effectiveSurfaceClearance < best) {
          best = effectiveSurfaceClearance;
          result = { distance: centerDistance, surfaceDistance, effectiveSurfaceClearance, segment };
        }
      }
      return result ?? { distance: Infinity, surfaceDistance: Infinity, effectiveSurfaceClearance: Infinity, segment: null };
    },
  };
}

function edgeKey(a, b) { return `${Math.min(a, b)}:${Math.max(a, b)}`; }
function sectorMid(sector, ring) { return RING_OFFSETS[ring] + PI2 * (sector + 0.5) / RING_SECTORS[ring]; }
function sectorEdge(sector, ring) { return RING_OFFSETS[ring] + PI2 * sector / RING_SECTORS[ring]; }
function angleNear(angle, reference) { return angle + Math.round((reference - angle) / PI2) * PI2; }

function contourArc(inset, start, end) {
  const approximateLength = Math.abs(end - start) * 1.05;
  const count = Math.max(16, Math.ceil(approximateLength / 0.009));
  return Array.from({ length: count + 1 }, (_, index) => offsetPoint(start + (end - start) * index / count, inset));
}

function radialDividerPoint(angle, inset) { return offsetPoint(angle, inset); }

function radialDivider(angle, startInset, endInset) {
  // A sector boundary follows one ray from the heart's interior anchor. Since
  // both endpoints are on that same ray, this exact segment needs no sampled
  // intermediate offsets and cannot drift from either curved band boundary.
  return [radialDividerPoint(angle, startInset), radialDividerPoint(angle, endInset)];
}

function polylineLength(points) { return points.slice(1).reduce((sum, point, index) => sum + distance(point, points[index]), 0); }
function polylineMidpoint(points) {
  const target = polylineLength(points) / 2; let passed = 0;
  for (let index = 1; index < points.length; index++) {
    const length = distance(points[index - 1], points[index]);
    if (passed + length >= target) return mix(points[index - 1], points[index], (target - passed) / length);
    passed += length;
  }
  return copy(points.at(-1));
}

function makeMesh() {
  const nodes = [], candidates = [], ringNodeIds = [];
  for (let ring = 0; ring < RING_CENTERS.length; ring++) {
    ringNodeIds[ring] = [];
    for (let sector = 0; sector < RING_SECTORS[ring]; sector++) {
      const alpha = sectorMid(sector, ring), center = offsetPoint(alpha, RING_CENTERS[ring]);
      ringNodeIds[ring].push(nodes.length);
      nodes.push({ id: nodes.length, ring, sector, alpha, t: boundaryRay(alpha).t, ...center });
    }
  }
  nodes.push({ id: nodes.length, ring: -1, sector: 0, alpha: null, t: null, ...copy(CENTER) });
  const centerId = nodes.length - 1;
  const add = (a, b, kind, points, details = {}) => {
    const dividerLength = polylineLength(points);
    // A shared wall shorter than the nominal 0.15-unit lane cannot provide a
    // comfortable opening. Omit that adjacency and let the topology adapt.
    if (dividerLength < 0.14) return;
    const { portal: specifiedPortal, ...metadata } = details;
    const portal = specifiedPortal ? copy(specifiedPortal) : polylineMidpoint(points);
    const length = distance(nodes[a], portal) + distance(portal, nodes[b]);
    candidates.push({ id: candidates.length, a, b, kind, points, portal, dividerLength, length, ...metadata });
  };
  for (let ring = 0; ring < RING_CENTERS.length; ring++) {
    const startInset = ring === 0 ? 0 : BAND_BOUNDARIES[ring - 1];
    const endInset = BAND_BOUNDARIES[ring];
    for (let sector = 0; sector < RING_SECTORS[ring]; sector++) {
      const next = (sector + 1) % RING_SECTORS[ring], boundary = sectorEdge(sector + 1, ring);
      const points = radialDivider(boundary, startInset, endInset);
      const portalInset = (startInset + endInset) / 2;
      const nearNotchOrTip = Math.abs(Math.cos(boundary)) < 1e-8;
      add(ringNodeIds[ring][sector], ringNodeIds[ring][next], 'sector-wall', points,
        { ring, boundarySector: sector, portalAngle: boundary, portal: radialDividerPoint(boundary, portalInset),
          blockedEdge: nearNotchOrTip });
    }
  }
  for (let outerRing = 0; outerRing < RING_CENTERS.length - 1; outerRing++) {
    const innerRing = outerRing + 1, inset = BAND_BOUNDARIES[outerRing];
    for (let sector = 0; sector < RING_SECTORS[outerRing]; sector++) {
      const start = sectorEdge(sector, outerRing), end = sectorEdge(sector + 1, outerRing);
      const alpha = (start + end) / 2;
      const innerSector = Math.floor(wrap(alpha - RING_OFFSETS[innerRing]) / (PI2 / RING_SECTORS[innerRing])) % RING_SECTORS[innerRing];
      add(ringNodeIds[outerRing][sector], ringNodeIds[innerRing][innerSector], 'band-wall', contourArc(inset, start, end),
        { sector, innerSector, innerRing, outerRing, inset, portalAngle: alpha, portal: offsetPoint(alpha, inset) });
    }
  }
  const innerRing = RING_CENTERS.length - 1, inset = BAND_BOUNDARIES.at(-1);
  for (let sector = 0; sector < RING_SECTORS[innerRing]; sector++) {
    const start = sectorEdge(sector, innerRing), end = sectorEdge(sector + 1, innerRing), alpha = (start + end) / 2;
    add(ringNodeIds[innerRing][sector], centerId, 'core-wall', contourArc(inset, start, end),
      { sector, inset, portalAngle: alpha, portal: offsetPoint(alpha, inset) });
  }
  return { nodes, candidates, centerId, ringNodeIds };
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

function buildTopology(nodes, candidates, random) {
  const parent = nodes.map((_, index) => index), rank = nodes.map(() => 0);
  const find = value => { while (parent[value] !== value) { parent[value] = parent[parent[value]]; value = parent[value]; } return value; };
  const tree = [];
  const usableCandidates = candidates.filter(edge => !edge.blockedEdge);
  const fixedOpenEdges = usableCandidates.filter(edge => edge.fixedOpen);
  const remainingEdges = shuffle(usableCandidates.filter(edge => !edge.fixedOpen), random);
  for (const edge of fixedOpenEdges) {
    let a = find(edge.a), b = find(edge.b);
    if (a === b) return null;
    if (rank[a] < rank[b]) [a, b] = [b, a];
    parent[b] = a; if (rank[a] === rank[b]) rank[a]++;
    tree.push(edge);
  }
  for (const edge of remainingEdges) {
    let a = find(edge.a), b = find(edge.b);
    if (a === b) continue;
    if (rank[a] < rank[b]) [a, b] = [b, a];
    parent[b] = a; if (rank[a] === rank[b]) rank[a]++;
    tree.push(edge);
  }
  if (tree.length !== nodes.length - 1) return null;
  const selected = [...tree], degree = nodes.map(() => 0), treeIds = new Set(tree.map(edge => edge.id));
  for (const edge of tree) { degree[edge.a]++; degree[edge.b]++; }
  const loops = shuffle(usableCandidates.filter(edge => !treeIds.has(edge.id) && nodes[edge.a].ring >= 0 && nodes[edge.b].ring >= 0), random);
  for (const edge of loops) {
    if (selected.length - nodes.length + 1 >= TARGET_CYCLE_RANK) break;
    if (degree[edge.a] >= 4 || degree[edge.b] >= 4) continue;
    selected.push(edge); degree[edge.a]++; degree[edge.b]++;
  }
  if (selected.length - nodes.length + 1 !== TARGET_CYCLE_RANK) return null;
  const graph = nodes.map(() => []);
  selected.forEach(edge => { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); });
  return { edges: selected, graph, degree };
}

function dijkstra(source, graph, lookup, nodes) {
  const distances = Array(graph.length).fill(Infinity), parent = Array(graph.length).fill(null), parentEdge = Array(graph.length).fill(null), visited = new Set();
  distances[source] = 0;
  while (visited.size < graph.length) {
    let current = -1;
    for (let id = 0; id < graph.length; id++) if (!visited.has(id) && (current < 0 || distances[id] < distances[current])) current = id;
    if (current < 0 || !Number.isFinite(distances[current])) break;
    visited.add(current);
    for (const next of graph[current]) {
      const edge = lookup.get(edgeKey(current, next));
      if (distances[current] + edge.length < distances[next]) {
        distances[next] = distances[current] + edge.length; parent[next] = current; parentEdge[next] = edge.id;
      }
    }
  }
  return { distances, parent, parentEdge };
}

function readPath(target, source, result) {
  const nodes = [], edges = [];
  for (let at = target; at !== null; at = result.parent[at]) { nodes.push(at); if (at !== source) edges.push(result.parentEdge[at]); }
  return { nodes: nodes.reverse(), edges: edges.reverse() };
}

function optionalBranchDepth(members, graph, edges, route) {
  const branch = new Set(members), weights = new Map(edges.map(edge => [edgeKey(edge.a, edge.b), edge.length]));
  const distanceByNode = new Map(), settled = new Set();
  for (const node of members) for (const neighbor of graph[node]) if (route.has(neighbor)) {
    const value = weights.get(edgeKey(node, neighbor)) ?? Infinity;
    distanceByNode.set(node, Math.min(distanceByNode.get(node) ?? Infinity, value));
  }
  while (true) {
    let current = -1, currentDistance = Infinity;
    for (const [node, value] of distanceByNode) if (!settled.has(node) && value < currentDistance) {
      current = node; currentDistance = value;
    }
    if (current < 0) break;
    settled.add(current);
    for (const next of graph[current]) {
      if (!branch.has(next) || settled.has(next)) continue;
      const candidate = currentDistance + (weights.get(edgeKey(current, next)) ?? Infinity);
      if (candidate < (distanceByNode.get(next) ?? Infinity)) distanceByNode.set(next, candidate);
    }
  }
  return Math.max(0, ...distanceByNode.values());
}

function pathMetrics(path, graph, edges, nodes) {
  const route = new Set(path), routeJunctions = path.slice(1, -1).filter(id => graph[id].length >= 3);
  let meaningfulDecisions = 0;
  for (let index = 1; index < path.length - 1; index++) {
    const node = path[index], previous = path[index - 1], next = path[index + 1];
    if (graph[node].some(alternative => alternative !== previous && alternative !== next
      && edges.find(edge => edgeKey(edge.a, edge.b) === edgeKey(node, alternative))?.dividerLength >= 0.13)) meaningfulDecisions++;
  }
  const visited = new Set(route), branches = [];
  for (let id = 0; id < graph.length; id++) {
    if (visited.has(id)) continue;
    const members = [], queue = [id]; visited.add(id);
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]; members.push(current);
      for (const other of graph[current]) if (!visited.has(other)) { visited.add(other); queue.push(other); }
    }
    const memberSet = new Set(members), branchEdges = edges.filter(edge => memberSet.has(edge.a) || memberSet.has(edge.b));
    branches.push({ nodes: members.length, length: branchEdges.reduce((sum, edge) => sum + edge.length, 0),
      depth: optionalBranchDepth(members, graph, edges, route) });
  }
  branches.sort((a, b) => b.length - a.length);
  const routePoints = path.map(id => nodes[id]);
  const usedLeftLobe = routePoints.some(point => point.x < -0.18 && point.y < 0.05);
  const usedRightLobe = routePoints.some(point => point.x > 0.18 && point.y < 0.05);
  const solutionLength = path.slice(1).reduce((sum, target, index) => {
    const edge = edges.find(candidate => edgeKey(candidate.a, candidate.b) === edgeKey(path[index], target)); return sum + (edge?.length ?? 0);
  }, 0);
  return { meaningfulDecisions, routeJunctions: routeJunctions.length, routePoints, solutionLength,
    optionalBranches: branches.length, largestOptionalBranch: branches[0]?.length ?? 0,
    largestOptionalDepth: branches[0]?.depth ?? 0, deadEnds: graph.filter(neighbors => neighbors.length === 1).length,
    usedLeftLobe, usedRightLobe, cycleRank: edges.length - nodes.length + 1,
    coreTransitions: path.reduce((sum, id, index) => sum + Number(index > 0 && nodes[id].ring !== nodes[path[index - 1]].ring), 0) };
}

function selectEndpoints(nodes, topology, candidates, random) {
  const lookup = new Map(topology.edges.map(edge => [edgeKey(edge.a, edge.b), edge]));
  const outer = nodes.filter(node => node.ring === 0 && Math.abs(Math.cos(node.alpha)) >= 0.25)
    .map(node => node.id);
  const exits = outer.filter(id => topology.graph[id].length === 1), pairs = [];
  for (const exit of exits) {
    const shortest = dijkstra(exit, topology.graph, lookup, nodes);
    for (const start of outer) {
      if (start === exit || distance(nodes[start], nodes[exit]) < 0.72) continue;
      const reverse = readPath(start, exit, shortest), found = { nodes: reverse.nodes.reverse(), edges: reverse.edges.reverse() };
      const metrics = pathMetrics(found.nodes, topology.graph, topology.edges, nodes);
      if (metrics.solutionLength < 1.6 || metrics.meaningfulDecisions < QUALITY_MIN_DECISIONS
        || metrics.coreTransitions < 2 || metrics.largestOptionalBranch < 0.25) continue;
      const score = metrics.meaningfulDecisions * 1.7 + Math.min(metrics.solutionLength, 3.5) * 0.65
        + Math.min(metrics.largestOptionalBranch, 1.2) * 0.35 + Number(metrics.usedLeftLobe) + Number(metrics.usedRightLobe);
      pairs.push({ start, exit, path: found.nodes, routeEdges: found.edges, quality: metrics, score });
    }
  }
  if (!pairs.length) return null;
  pairs.sort((a, b) => b.score - a.score);
  const finalists = pairs.filter(pair => pair.score >= pairs[0].score * 0.9);
  return finalists[Math.floor(random() * finalists.length)];
}

function polylineSubpath(points, startDistance, endDistance) {
  const result = []; let passed = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index], length = distance(a, b), segmentStart = passed, segmentEnd = passed + length;
    if (segmentEnd >= startDistance && segmentStart <= endDistance && length > 0) {
      const from = Math.max(0, (startDistance - segmentStart) / length), to = Math.min(1, (endDistance - segmentStart) / length);
      const p0 = mix(a, b, from), p1 = mix(a, b, to);
      if (!result.length || distance(result.at(-1), p0) > 1e-8) result.push(p0);
      if (distance(result.at(-1), p1) > 1e-8) result.push(p1);
    }
    passed = segmentEnd;
  }
  return result;
}

function polylineDistanceAtPoint(points, target) {
  let bestDistanceSquared = Infinity, bestAlong = 0, passed = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index], dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const amount = length ? Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / (length * length))) : 0;
    const projected = mix(a, b, amount), delta = (projected.x - target.x) ** 2 + (projected.y - target.y) ** 2;
    if (delta < bestDistanceSquared) { bestDistanceSquared = delta; bestAlong = passed + length * amount; }
    passed += length;
  }
  return bestAlong;
}

function splitWallForDoorway(points, width, portal) {
  const total = polylineLength(points), opening = Math.min(width, total);
  // Do not leave sub-marker wall nubs at a nominally open connection. Their
  // rendered tips look like open space but can still stop the pencil footprint.
  if (total - opening < 2 * REQUIRED_INTERNAL_CLEARANCE + 0.004) return [];
  const center = polylineDistanceAtPoint(points, portal), start = Math.max(0, Math.min(total - opening, center - opening / 2)), end = start + opening;
  return [polylineSubpath(points, 0, start), polylineSubpath(points, end, total)].filter(path => path.length >= 2);
}

function svgPoint(point, size = 400) {
  const scale = size / (2 * VIEW_RADIUS);
  return { x: (point.x + VIEW_RADIUS) * scale, y: (point.y + VIEW_RADIUS) * scale };
}

function pathData(points) {
  if (points.length < 2) return '';
  return points.map((point, index) => { const mapped = svgPoint(point); return `${index ? 'L' : 'M'}${mapped.x.toFixed(2)},${mapped.y.toFixed(2)}`; }).join('');
}

function toWallSegments(points, wallId, wallType, wallHalfWidth, geometryMargin = WALL_GEOMETRY_MARGIN) {
  const scale = 400 / (2 * VIEW_RADIUS);
  const rendered = points.map(point => {
    const mapped = svgPoint(point);
    return { x: Number(mapped.x.toFixed(2)) / scale - VIEW_RADIUS,
      y: Number(mapped.y.toFixed(2)) / scale - VIEW_RADIUS };
  });
  return rendered.slice(1).map((point, index) => ({ a: copy(rendered[index]), b: copy(point), wallId, wallType,
    wallHalfWidth, geometryMargin, queryPadding: wallHalfWidth + geometryMargin + MARKER_RADIUS + 0.01 }));
}

function portalNormal(t, position) {
  const before = heartBoundaryPoint(t - 0.0005), after = heartBoundaryPoint(t + 0.0005);
  const tx = after.x - before.x, ty = after.y - before.y, length = Math.hypot(tx, ty);
  const candidates = [{ x: ty / length, y: -tx / length }, { x: -ty / length, y: tx / length }];
  return candidates.find(candidate => !pointInPolygon({ x: position.x + candidate.x * 0.002, y: position.y + candidate.y * 0.002 })) ?? candidates[0];
}

function makePortal(node) {
  const boundary = boundaryRay(node.alpha), position = boundary.point, direction = portalNormal(boundary.t, position);
  return { nodeId: node.id, t: boundary.t, alpha: node.alpha, position, direction, angle: Math.atan2(direction.y, direction.x),
    outside: { x: position.x + direction.x * OUTSIDE_DISTANCE, y: position.y + direction.y * OUTSIDE_DISTANCE } };
}

function makeBoundary(portals) {
  const wallSegments = [], paths = [];
  let current = [];
  for (let index = 0; index < OUTER_POLYGON.length; index++) {
    const a = OUTER_POLYGON[index], b = OUTER_POLYGON[(index + 1) % OUTER_POLYGON.length], midpoint = mix(a, b, 0.5);
    const open = portals.some(portal => distance(midpoint, portal.position) < PORTAL_HALF_WIDTH);
    if (!open) {
      if (!current.length) current.push(a);
      current.push(b);
      wallSegments.push(...toWallSegments([a, b], `heart-rim-${index}`, 'outer-boundary', OUTER_WALL_HALF_WIDTH));
    } else if (current.length > 1) { paths.push(pathData(current)); current = []; }
  }
  if (current.length > 1) paths.push(pathData(current));
  // Join the retained sections on either side of sample index zero without
  // bridging either opening. The single uninterrupted loop is already correct.
  return { wallSegments, paths };
}

function buildWallGeometry(candidates, selectedEdges, portals) {
  const open = new Set(selectedEdges.map(edge => edge.id)), collisionSegments = [], svgWallPaths = [];
  for (const edge of candidates) {
    if (edge.fixedOpen) continue;
    // A removed shared wall is the region-to-region passage. On the curved
    // Heart mesh, the neighboring contour can meet a divider obliquely; a
    // short capped opening would leave visually misleading pencil traps.
    // Use the full shared edge as the junction aperture.
    const pieces = open.has(edge.id) ? [] : [edge.points];
    for (let part = 0; part < pieces.length; part++) {
      const points = pieces[part], id = `heart-divider-${edge.id}-${part}`;
      collisionSegments.push(...toWallSegments(points, id, 'internal-divider', INTERNAL_WALL_HALF_WIDTH));
      svgWallPaths.push(pathData(points));
    }
  }
  const boundary = makeBoundary(portals);
  collisionSegments.push(...boundary.wallSegments);
  return { collisionSegments, svgWallPaths, svgBoundaryPaths: boundary.paths };
}

function segmentIsLegal(geometry, from, to, step = 0.004) {
  const count = Math.max(1, Math.ceil(distance(from, to) / step));
  for (let index = 0; index <= count; index++) {
    if (!geometry.isLegalPoint(mix(from, to, index / count))) return false;
  }
  return true;
}

function inPortalLane(point, portal, min, max, halfWidth) {
  const dx = point.x - portal.position.x, dy = point.y - portal.position.y;
  const along = dx * portal.direction.x + dy * portal.direction.y;
  const across = Math.abs(dx * portal.direction.y - dy * portal.direction.x);
  return along >= min && along <= max && across <= halfWidth;
}

function attachHeartGeometry(maze) {
  const geometry = maze.geometry, wallIndex = buildSegmentIndex(geometry.collisionSegments);
  geometry.wallIndex = wallIndex;
  geometry.nearestWallAt = (point, radius = 0.22) => {
    const result = wallIndex.nearestSurface(point, radius), segment = result.segment;
    return segment ? { wallId: segment.wallId, wallType: segment.wallType, wallCenterDistance: result.distance,
      wallSurfaceDistance: result.surfaceDistance, wallHalfWidth: segment.wallHalfWidth, geometryMargin: segment.geometryMargin,
      requiredCenterClearance: Math.max(MARKER_RADIUS, INK_RADIUS) + segment.wallHalfWidth + segment.geometryMargin } : null;
  };
  geometry.clearanceAt = point => {
    const nearest = wallIndex.nearestSurface(point, 0.22);
    return { wallDistance: nearest.distance, wallSurfaceDistance: nearest.surfaceDistance,
      effectiveWallClearance: nearest.effectiveSurfaceClearance, nearestWall: nearest.segment ? geometry.nearestWallAt(point) : null,
      markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, minimumUsableCenterWidth: geometry.minimumUsableCenterWidth };
  };
  geometry.distanceToPassage = point => wallIndex.nearestSurface(point, 0.22).distance;
  geometry.isLegalPoint = (point, tolerance = 0) => {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
    const inside = pointInPolygon(point, geometry.boundaryPolygon);
    const exitLane = inPortalLane(point, maze.exit, -0.03, OUTSIDE_DISTANCE + 0.005, geometry.exitUsableHalfWidth);
    if (!inside && !exitLane) return false;
    return wallIndex.hasClearance(point, Math.max(MARKER_RADIUS, INK_RADIUS), tolerance);
  };
  geometry.containsMazePoint = geometry.isLegalPoint;
  geometry.crossExit = (from, to) => {
    const portal = maze.exit, previous = (from.x - portal.position.x) * portal.direction.x + (from.y - portal.position.y) * portal.direction.y;
    const current = (to.x - portal.position.x) * portal.direction.x + (to.y - portal.position.y) * portal.direction.y;
    const startsAtOpening = Math.abs(previous) <= 1e-7
      && inPortalLane(from, portal, -1e-7, 1e-7, geometry.exitUsableHalfWidth);
    if (previous > 1e-7 || current <= 0 || current <= previous
      || (!pointInPolygon(from, geometry.boundaryPolygon) && !startsAtOpening)
      || pointInPolygon(to, geometry.boundaryPolygon)) return false;
    const t = -previous / (current - previous), crossing = mix(from, to, t);
    const across = Math.abs((crossing.x - portal.position.x) * portal.direction.y - (crossing.y - portal.position.y) * portal.direction.x);
    return across <= geometry.exitUsableHalfWidth;
  };
  return maze;
}

function generateCandidate(seed, attempt, selectionMode) {
  const random = createPolarRandom((Number(seed) + Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  const { nodes, candidates } = makeMesh(), topology = buildTopology(nodes, candidates, random);
  if (!topology) return null;
  const selected = selectEndpoints(nodes, topology, candidates, random);
  if (!selected) { if (globalThis.process?.env?.HEART_DEBUG) console.log('no-endpoint-pair', seed, attempt, topology.graph.map(row => row.length)); return null; }
  if (!selected) return null;
  const selectedEdges = topology.edges.map(edge => ({ ...edge }));
  const portals = { entrance: makePortal(nodes[selected.start]), exit: makePortal(nodes[selected.exit]) };
  const start = copy(nodes[selected.start]);
  const walls = buildWallGeometry(candidates, selectedEdges, [portals.entrance, portals.exit]);
  const minRadialCellWidth = Math.min(...BAND_BOUNDARIES.map((level, index) =>
    index === 0 ? level : level - BAND_BOUNDARIES[index - 1]));
  const minDoorwayWidth = Math.min(...selectedEdges.map(edge => Math.min(OPENING_WIDTH, edge.dividerLength * 0.98)));
  const minimumUsableCenterWidth = Math.min(minRadialCellWidth - 2 * REQUIRED_INTERNAL_CLEARANCE,
    minDoorwayWidth - 2 * REQUIRED_INTERNAL_CLEARANCE,
    2 * (PORTAL_HALF_WIDTH - REQUIRED_OUTER_CLEARANCE));
  if (minimumUsableCenterWidth < 0.055) { if (globalThis.process?.env?.HEART_DEBUG) console.log('clearance-reject', seed, attempt, { minRadialCellWidth, minDoorwayWidth, minimumUsableCenterWidth }); return null; }
  const geometryFingerprint = fingerprint(JSON.stringify({ model: MODEL, bandBoundaries: BAND_BOUNDARIES, silhouette: HEART_SEGMENTS,
    ringSectors: RING_SECTORS,
    passages: selectedEdges.map(edge => [edge.a, edge.b]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), start: selected.start, exit: selected.exit }));
  const entry = portals.entrance, exitPortal = portals.exit;
  const exit = { position: exitPortal.position, direction: exitPortal.direction, angle: exitPortal.angle,
    outside: exitPortal.outside, edge: 'heart-boundary', node: selected.exit, t: exitPortal.t };
  const entrance = { position: entry.position, direction: entry.direction, angle: entry.angle,
    edge: 'heart-boundary', node: selected.start, t: entry.t };
  const geometry = {
    model: MODEL, densityProfile: 'heart-offset-walls-adaptive-8-8-4', worldViewRadius: VIEW_RADIUS,
    boundaryPolygon: OUTER_POLYGON.map(copy), boundaryCurveSamples: OUTER_POLYGON.length, center: copy(CENTER),
    bandBoundaries: [...BAND_BOUNDARIES], offsetLevels: [...OFFSET_LEVELS], ringCenters: [...RING_CENTERS], sectorCount: [...RING_SECTORS],
    regionConstruction: 'signed-distance contour walls plus shared radial dividers',
    corridorWidth: minRadialCellWidth, halfWidth: minRadialCellWidth / 2,
    markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, internalWallHalfWidth: INTERNAL_WALL_HALF_WIDTH,
    outerWallHalfWidth: OUTER_WALL_HALF_WIDTH, requiredInternalClearance: REQUIRED_INTERNAL_CLEARANCE,
    requiredOuterClearance: REQUIRED_OUTER_CLEARANCE, minimumUsableCenterWidth, minimumDoorwayWidth: minDoorwayWidth,
    exitUsableHalfWidth: PORTAL_HALF_WIDTH - REQUIRED_OUTER_CLEARANCE, openingWidth: OPENING_WIDTH,
    curveApproximationError: WALL_GEOMETRY_MARGIN, contourApproximationError: 0.0035,
    renderStep: GRID_SAMPLE_STEP, outsideDistance: OUTSIDE_DISTANCE, collisionSegments: walls.collisionSegments,
    wallPaths: walls.collisionSegments.map(segment => [segment.a, segment.b]),
    svgWallPaths: walls.svgWallPaths, svgBoundaryPaths: walls.svgBoundaryPaths,
  };
  const maze = {
    mazeFormat: 'organic', shapeId: 'heart', shapeName: 'Heart', selectionMode,
    seed: Number(seed) >>> 0, attempt: attempt + 1, width: null, height: null, cells: [], mask: null,
    layoutFingerprint: geometryFingerprint, nodes: nodes.map(node => ({ ...node })), edges: selectedEdges,
    graph: topology.graph.map(neighbors => [...neighbors]), solutionNodePath: selected.path,
    solutionEdgePath: selected.routeEdges, start, end: copy(exit.position), entrance, exit, geometry,
    quality: { ...selected.quality, nodeCount: nodes.length, edgeCount: selectedEdges.length,
      cycleRank: selectedEdges.length - nodes.length + 1, exitInternalDegree: topology.graph[selected.exit].length,
      exitGatedCells: 0, minimumCorridorWidth: minRadialCellWidth,
      minimumUsableCenterWidth, minimumDoorwayWidth: minDoorwayWidth,
      wallSegmentCount: walls.collisionSegments.length, activeCellCount: nodes.length,
      upperLobeUse: [selected.quality.usedLeftLobe, selected.quality.usedRightLobe] },
    generationAttempts: attempt + 1, generationDurationMs: 0, unitsPerSecond: 0.42,
  };
  attachHeartGeometry(maze);
  if (globalThis.process?.env?.HEART_DEBUG) for (const node of maze.nodes) if (!geometry.isLegalPoint(node)) console.log('illegal-node', seed, node, geometry.nearestWallAt(node));
  return maze;
}

/** Generates a seeded heart maze from curved regions and opened shared walls. */
export function createHeartMaze({ seed = 1, selectionMode = 'chosen', maxAttempts = MAX_ATTEMPTS } = {}) {
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('Heart seed and attempt limit must be integers.');
  if (!['chosen', 'surprise'].includes(selectionMode)) throw new TypeError('Heart selection mode must be chosen or surprise.');
  const started = globalThis.performance?.now?.() ?? Date.now();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const maze = generateCandidate(seed, attempt, selectionMode);
    if (!maze) continue;
    if (!validateHeartMaze(maze)) { if (globalThis.process?.env?.HEART_DEBUG) console.log('validation-reject', seed, attempt); continue; }
    maze.generationDurationMs = (globalThis.performance?.now?.() ?? Date.now()) - started;
    return maze;
  }
  throw new Error(`Heart seed ${seed} failed geometry or route quality validation after ${maxAttempts} attempts.`);
}

export function hydrateHeartMaze(serialized) {
  if (serialized?.geometry?.model !== MODEL || !Array.isArray(serialized.geometry.collisionSegments)) throw new TypeError('Serialized Heart geometry is incomplete.');
  return attachHeartGeometry({ ...serialized, geometry: { ...serialized.geometry } });
}

export function serializeHeartMaze(maze) {
  const { wallIndex, nearestWallAt, clearanceAt, distanceToPassage,
    isLegalPoint, containsMazePoint, crossExit, ...geometry } = maze.geometry;
  return { ...maze, geometry };
}

/** Trace a selected logical connection through its real doorway in either direction. */
export function getHeartPassagePolyline(maze, edgeId, fromNodeId) {
  return buildHeartPassagePolyline(maze, edgeId, fromNodeId, true);
}

function buildHeartPassagePolyline(maze, edgeId, fromNodeId, validate = true) {
  const edge = maze.edges.find(candidate => candidate.id === edgeId);
  if (!edge || ![edge.a, edge.b].includes(fromNodeId)) throw new RangeError(`Heart passage ${edgeId} is not incident to node ${fromNodeId}.`);
  const toNodeId = edge.a === fromNodeId ? edge.b : edge.a;
  const approach = routeLegFromNode(maze.nodes[fromNodeId], edge);
  const departure = routeLegFromNode(maze.nodes[toNodeId], edge).reverse();
  const route = [...approach, ...departure.slice(1)];
  if (!validate) return route;
  const invalidPoint = route.find(point => !maze.geometry.isLegalPoint(point, 0.0005));
  const invalidSegment = route.slice(1).findIndex((point, index) => !segmentIsLegal(maze.geometry, route[index], point, 0.003));
  if (invalidPoint || invalidSegment >= 0) {
    if (globalThis.process?.env?.HEART_DEBUG) console.log('passage-route-invalid', maze.seed, edge.id, fromNodeId, {
      portal: edge.portal, edgeKind: edge.kind, edgePortalAngle: edge.portalAngle,
      fromNode: maze.nodes[fromNodeId], toNode: maze.nodes[toNodeId], invalidPoint,
      wall: invalidPoint ? maze.geometry.nearestWallAt(invalidPoint) : null,
      invalidSegment: invalidSegment >= 0 ? [route[invalidSegment], route[invalidSegment + 1]] : null,
      badSample: invalidSegment >= 0 ? (() => {
        const a = route[invalidSegment], b = route[invalidSegment + 1], length = distance(a, b);
        for (let i = 0; i <= Math.ceil(length / 0.003); i++) {
          const point = mix(a, b, i / Math.ceil(length / 0.003));
          if (!maze.geometry.isLegalPoint(point, 0.0005)) return { point, inside: pointInPolygon(point, maze.geometry.boundaryPolygon),
            wall: maze.geometry.nearestWallAt(point), clearance: maze.geometry.clearanceAt(point) };
        }
        return null;
      })() : null,
    });
    throw new Error(`Heart passage ${edgeId} has no physical route through its visible opening.`);
  }
  return route;
}

/** Returns a traceable path through cell regions and the actual shared-wall doorways. */
export function getHeartSolutionPolyline(maze, { validatePassages = true } = {}) {
  const output = [copy(maze.nodes[maze.solutionNodePath[0]])];
  for (let index = 1; index < maze.solutionNodePath.length; index++) {
    const from = maze.solutionNodePath[index - 1], edgeId = maze.solutionEdgePath[index - 1];
    const passage = buildHeartPassagePolyline(maze, edgeId, from, validatePassages);
    output.push(...passage.slice(1));
  }
  // Reach the exact boundary portal along the last region's radial axis, then
  // cross outward along the true local surface normal. This avoids cutting
  // across the curved rim obliquely near a lobe or the lower tip.
  output.push(copy(maze.exit.position), copy(maze.exit.outside));
  return output;
}

function routeLegFromNode(node, edge) {
  if (node.ring < 0) return [copy(node), copy(edge.portal)];
  const angle = angleNear(edge.portalAngle ?? node.alpha, node.alpha);
  const centerline = contourArc(RING_CENTERS[node.ring], node.alpha, angle);
  return [...centerline, copy(edge.portal)];
}

export function validateHeartMaze(maze) {
  if (maze?.mazeFormat !== 'organic' || maze.shapeId !== 'heart' || maze.geometry?.model !== MODEL) return false;
  const expectedNodes = RING_SECTORS.reduce((sum, count) => sum + count, 0) + 1;
  if (maze.nodes.length !== maze.graph.length || maze.graph.length !== expectedNodes
    || maze.edges.length !== maze.nodes.length - 1 + TARGET_CYCLE_RANK
    || maze.quality.cycleRank !== TARGET_CYCLE_RANK || maze.geometry.collisionSegments.length === 0) return false;
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  if (reached.size !== maze.nodes.length) return false;
  for (let id = 0; id < maze.graph.length; id++) for (const next of maze.graph[id]) if (!maze.graph[next]?.includes(id)) return false;
  if (maze.graph[maze.exit.node].length !== 1 || maze.quality.exitGatedCells !== 0
    || maze.quality.meaningfulDecisions < QUALITY_MIN_DECISIONS || maze.quality.solutionLength < 1.6
    || maze.quality.coreTransitions < 2 || maze.quality.largestOptionalBranch < 0.25
    || maze.quality.minimumUsableCenterWidth < 0.055) return false;
  if (!pointInPolygon(maze.start, maze.geometry.boundaryPolygon) || !maze.geometry.isLegalPoint(maze.start)) return false;
  for (const node of maze.nodes) if (!pointInPolygon(node, maze.geometry.boundaryPolygon) || !maze.geometry.isLegalPoint(node)) return false;
  try {
    // Prove every generated passage is physically traversable in both
    // directions before the shape can enter ordinary Free Play.
    for (const edge of maze.edges) for (const from of [edge.a, edge.b]) getHeartPassagePolyline(maze, edge.id, from);
    const points = getHeartSolutionPolyline(maze, { validatePassages: false });
    for (let index = 1; index < points.length; index++) {
      if (!segmentIsLegal(maze.geometry, points[index - 1], points[index], 0.003)) return false;
    }
    return maze.geometry.crossExit(points.at(-2), points.at(-1));
  } catch { return false; }
}

export function heartPointToSvg(point, size = 400) { return svgPoint(point, size); }

export function heartWallGeometry(maze) {
  return { boundaries: [...maze.geometry.svgBoundaryPaths], walls: [...maze.geometry.svgWallPaths],
    entrance: { ...svgPoint(maze.entrance.position), angle: maze.entrance.angle },
    exit: { ...svgPoint(maze.exit.position), angle: maze.exit.angle }, start: svgPoint(maze.start) };
}

export const HEART_MAZE_CONSTANTS = Object.freeze({ model: MODEL, viewRadius: VIEW_RADIUS, center: CENTER,
  bandBoundaries: BAND_BOUNDARIES, offsetLevels: OFFSET_LEVELS, ringCenters: RING_CENTERS, sectorCount: RING_SECTORS,
  markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, internalWallHalfWidth: INTERNAL_WALL_HALF_WIDTH,
  outerWallHalfWidth: OUTER_WALL_HALF_WIDTH, requiredInternalClearance: REQUIRED_INTERNAL_CLEARANCE,
  requiredOuterClearance: REQUIRED_OUTER_CLEARANCE, openingWidth: OPENING_WIDTH,
  minimumDecisions: QUALITY_MIN_DECISIONS, targetCycleRank: TARGET_CYCLE_RANK,
  speed: 0.42, renderStep: GRID_SAMPLE_STEP, maxAttempts: MAX_ATTEMPTS });
