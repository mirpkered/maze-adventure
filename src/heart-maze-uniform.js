import { createPolarRandom, POLAR_CIRCLE_CONSTANTS } from './polar-maze.js';

// A jittered planar scaffold provides topology only. Playable space is the
// union of fixed-width curved passage tubes; the rendered/collision walls are
// extracted from that same union, so room size and silhouette taper do not
// change ordinary passage width.
const MODEL = 'heart-uniform-width-maze-v2';
const VIEW_RADIUS = 1.16;
const CORRIDOR_WIDTH = 0.15;
const HALF_WIDTH = CORRIDOR_WIDTH / 2;
// A node's natural capsule union forms the junction. Do not add a larger
// node disk: that silently widens ordinary passages and makes the maze feel
// like a chain of rooms rather than consistent corridors.
const JUNCTION_RADIUS = HALF_WIDTH;
const SITE_SPACING = 0.28;
const SITE_JITTER = 0.007;
const SITE_BOUNDARY_MARGIN = 0.10;
const OUTSIDE_DISTANCE = 0.06;
const OUTSIDE_CENTERLINE_EXTENSION = 0.16;
const START_INSET = 0.07;
const OUTER_OPENING_WIDTH = 0.20;
const MAX_ATTEMPTS = 64;
const WALL_STEP = 0.005;
const CONTOUR_STEP = 0.006;
const CONTOUR_ERROR = CONTOUR_STEP * Math.SQRT2;
const MIN_CENTERLINE_CLEARANCE = 0.21;
const MIN_RIM_CENTERLINE_CLEARANCE = 0.092;
const CORRIDOR_WIDTH_TOLERANCE = 0.015;
const BOUNDARY_SAMPLE_COUNT = 2048;
const INTERNAL_WALL_HALF_WIDTH = 2.15 / (400 / (2 * VIEW_RADIUS)) / 2;
const OUTER_WALL_HALF_WIDTH = 2.8 / (400 / (2 * VIEW_RADIUS)) / 2;
const MARKER_RADIUS = POLAR_CIRCLE_CONSTANTS.pencilOuterRadius;
const INK_RADIUS = POLAR_CIRCLE_CONSTANTS.inkRadius;
const MOVING_FOOTPRINT = Math.max(MARKER_RADIUS, INK_RADIUS);
const GEOMETRY_MARGIN = 0.00012;
const REQUIRED_INTERNAL_CLEARANCE = MOVING_FOOTPRINT + INTERNAL_WALL_HALF_WIDTH + GEOMETRY_MARGIN;
const REQUIRED_OUTER_CLEARANCE = MOVING_FOOTPRINT + OUTER_WALL_HALF_WIDTH + GEOMETRY_MARGIN;
const INTERNAL_DOOR_CENTER_RANGE = CORRIDOR_WIDTH - 2 * REQUIRED_INTERNAL_CLEARANCE;
const OUTER_DOOR_CENTER_RANGE = OUTER_OPENING_WIDTH - 2 * REQUIRED_OUTER_CLEARANCE;
const MIN_SOLUTION_LENGTH = 1.8;
const MIN_MEANINGFUL_DECISIONS = 3;
const TARGET_CYCLE_RANK = 2;
const MIN_OPTIONAL_BRANCHES = 2;
const MIN_OPTIONAL_BRANCH_DEPTH = 0.3;
const MIN_ENDPOINT_SEPARATION = 0.55;
const MIN_ENDPOINT_ANGULAR_SEPARATION = 0.50;
const PORTAL_HALF_WIDTH = OUTER_OPENING_WIDTH / 2;
const PI2 = Math.PI * 2;
const BIN_SIZE = 0.10;
const POLYGON_Y_MIN = -0.8;
const POLYGON_Y_STEP = 0.01;
const POLYGON_Y_BINS = 180;
const polygonIndexCache = new WeakMap();

const copy = point => ({ x: point.x, y: point.y });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angularSeparation = (a, b) => {
  const first = Math.atan2(a.y, a.x), second = Math.atan2(b.y, b.x);
  return Math.abs(Math.atan2(Math.sin(first - second), Math.cos(first - second)));
};
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const edgeKey = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;

function fingerprint(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Balanced, proportionate heart: rounded lobes, restrained notch, fuller tip approach. */
export function heartBoundaryPoint(t, horizontalScale = 0.946) {
  const raw = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  const offset = 5 - raw;
  const y = -0.43 + offset * 0.03 + offset * offset * 0.0013;
  // Grow the proportionate silhouette evenly within the existing SVG panel;
  // the usable area gains capacity without squeezing any passage.
  return { x: horizontalScale * Math.sin(t) ** 3, y: 0.14 + (y - 0.14) * 1.1 };
}

function boundarySamples(count = BOUNDARY_SAMPLE_COUNT) {
  return Array.from({ length: count }, (_, index) => heartBoundaryPoint(PI2 * index / count));
}
const OUTER_POLYGON = boundarySamples();
const OUTER_BOUNDS = OUTER_POLYGON.reduce((bounds, point) => ({
  minX: Math.min(bounds.minX, point.x), maxX: Math.max(bounds.maxX, point.x),
  minY: Math.min(bounds.minY, point.y), maxY: Math.max(bounds.maxY, point.y),
}), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });

function buildPolygonIndexes(polygon) {
  const bins = Array.from({ length: POLYGON_Y_BINS }, () => []);
  const edgeBins = new Map();
  const edgeBinSize = 0.10;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    const firstY = Math.max(0, Math.floor((Math.min(a.y, b.y) - POLYGON_Y_MIN) / POLYGON_Y_STEP) - 1);
    const lastY = Math.min(bins.length - 1, Math.floor((Math.max(a.y, b.y) - POLYGON_Y_MIN) / POLYGON_Y_STEP) + 1);
    for (let bin = firstY; bin <= lastY; bin++) bins[bin].push([a, b]);
    const minX = Math.floor(Math.min(a.x, b.x) / edgeBinSize), maxX = Math.floor(Math.max(a.x, b.x) / edgeBinSize);
    const minBinY = Math.floor(Math.min(a.y, b.y) / edgeBinSize), maxBinY = Math.floor(Math.max(a.y, b.y) / edgeBinSize);
    for (let x = minX; x <= maxX; x++) for (let y = minBinY; y <= maxBinY; y++) {
      const key = `${x},${y}`;
      if (!edgeBins.has(key)) edgeBins.set(key, []);
      edgeBins.get(key).push(index);
    }
  }
  const index = { bins, minY: POLYGON_Y_MIN, step: POLYGON_Y_STEP, edgeBins, edgeBinSize };
  polygonIndexCache.set(polygon, index);
  return index;
}

function polygonIndex(polygon = OUTER_POLYGON) { return polygonIndexCache.get(polygon) ?? buildPolygonIndexes(polygon); }

function pointInPolygon(point, polygon = OUTER_POLYGON) {
  const index = polygonIndex(polygon), bin = Math.floor((point.y - index.minY) / index.step);
  if (bin < 0 || bin >= index.bins.length) return false;
  let inside = false;
  for (const [a, b] of index.bins[bin]) if ((a.y > point.y) !== (b.y > point.y)
    && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  return inside;
}

function pointSegmentDistanceSquared(point, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2)) : 0;
  return (point.x - a.x - dx * t) ** 2 + (point.y - a.y - dy * t) ** 2;
}

function pointSegmentDistanceSquaredXY(x, y, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length2)) : 0;
  return (x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2;
}

function nearestBoundary(point, polygon = OUTER_POLYGON) {
  const indexData = polygonIndex(polygon), bins = indexData.edgeBins, binSize = indexData.edgeBinSize;
  let bestSquared = Infinity, result = null, radius = binSize * 1.25;
  // A local bin query is exact as soon as its square includes the nearest
  // segment: every segment capable of being closer has a bounding box that
  // intersects the queried square and was inserted into one of these bins.
  // Grow only for points farther from the outline (such as interior sites).
  while (radius <= 2.5 && (!result || bestSquared > radius * radius)) {
    const candidates = new Set();
    const minX = Math.floor((point.x - radius) / binSize), maxX = Math.floor((point.x + radius) / binSize);
    const minY = Math.floor((point.y - radius) / binSize), maxY = Math.floor((point.y + radius) / binSize);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++)
      for (const candidate of bins.get(`${x},${y}`) ?? []) candidates.add(candidate);
    for (const segmentIndex of candidates) {
      const a = polygon[segmentIndex], b = polygon[(segmentIndex + 1) % polygon.length], dx = b.x - a.x, dy = b.y - a.y;
      const length2 = dx * dx + dy * dy, t = length2
        ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2)) : 0;
      const nearest = { x: a.x + dx * t, y: a.y + dy * t }, d2 = (point.x - nearest.x) ** 2 + (point.y - nearest.y) ** 2;
      if (d2 < bestSquared) {
        const tangentLength = Math.sqrt(length2), tangent = { x: dx / tangentLength, y: dy / tangentLength };
        const normals = [{ x: tangent.y, y: -tangent.x }, { x: -tangent.y, y: tangent.x }];
        const outward = normals.find(normal => !pointInPolygon({ x: nearest.x + normal.x * 0.002, y: nearest.y + normal.y * 0.002 }, polygon)) ?? normals[0];
        bestSquared = d2; result = { point: nearest, distance: Math.sqrt(d2), outward, tangent, segmentIndex, t: (segmentIndex + t) / polygon.length };
      }
    }
    radius *= 2;
  }
  return result;
}

function lineSegmentIntersectionParameter(a, b, c, d) {
  const ex = b.x - a.x, ey = b.y - a.y, fx = d.x - c.x, fy = d.y - c.y;
  const denominator = ex * fy - ey * fx;
  if (Math.abs(denominator) < 1e-12) return null;
  const cx = c.x - a.x, cy = c.y - a.y;
  const t = (cx * fy - cy * fx) / denominator, u = (cx * ey - cy * ex) / denominator;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

function clippedVoronoiFace(a, b, sites, polygon = OUTER_POLYGON) {
  const dx = b.x - a.x, dy = b.y - a.y, siteDistance = Math.hypot(dx, dy);
  if (!siteDistance) return [];
  const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, tangent = { x: -dy / siteDistance, y: dx / siteDistance };
  let low = -2, high = 2;
  for (const other of sites) {
    if (other.id === a.id || other.id === b.id) continue;
    // Along the perpendicular bisector, keep points at least as close to a/b
    // as to every other Voronoi site.
    const constant = (other.x * other.x + other.y * other.y - a.x * a.x - a.y * a.y) / 2
      - (midpoint.x * (other.x - a.x) + midpoint.y * (other.y - a.y));
    const coefficient = tangent.x * (other.x - a.x) + tangent.y * (other.y - a.y);
    if (Math.abs(coefficient) < 1e-12) { if (constant < -1e-10) return []; continue; }
    const limit = constant / coefficient;
    if (coefficient > 0) high = Math.min(high, limit); else low = Math.max(low, limit);
    if (high <= low) return [];
  }
  const start = { x: midpoint.x + tangent.x * low, y: midpoint.y + tangent.y * low };
  const end = { x: midpoint.x + tangent.x * high, y: midpoint.y + tangent.y * high };
  const extent = polygonIndex(polygon).edgeBinSize, bins = polygonIndex(polygon).edgeBins, candidates = new Set();
  const minX = Math.floor(Math.min(start.x, end.x) / extent), maxX = Math.floor(Math.max(start.x, end.x) / extent);
  const minY = Math.floor(Math.min(start.y, end.y) / extent), maxY = Math.floor(Math.max(start.y, end.y) / extent);
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const edge of bins.get(`${x},${y}`) ?? []) candidates.add(edge);
  const breaks = [0, 1];
  for (const edgeIndex of candidates) {
    const c = polygon[edgeIndex], d = polygon[(edgeIndex + 1) % polygon.length];
    const hit = lineSegmentIntersectionParameter(start, end, c, d);
    if (hit !== null) breaks.push(hit);
  }
  breaks.sort((x, y) => x - y);
  const unique = breaks.filter((value, index) => index === 0 || value - breaks[index - 1] > 1e-8), pieces = [];
  for (let index = 1; index < unique.length; index++) {
    const from = unique[index - 1], to = unique[index], mid = (from + to) / 2;
    if (to - from < 1e-7 || !pointInPolygon(mix(start, end, mid), polygon)) continue;
    const points = [mix(start, end, from), mix(start, end, to)];
    if (distance(points[0], points[1]) >= 0.006) pieces.push(points);
  }
  return pieces;
}

function curvedWall(points, bend) {
  if (points.length !== 2 || Math.abs(bend) < 1e-8) return points.map(copy);
  const [a, b] = points, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const count = Math.max(2, Math.ceil(length / WALL_STEP));
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = index / count, normalOffset = 4 * t * (1 - t) * bend;
    return { x: a.x + dx * t - dy / length * normalOffset, y: a.y + dy * t + dx / length * normalOffset };
  });
}

function polylineLength(points) { return points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0); }

function cubicPoints(a, first, second, b) {
  const polygonLength = distance(a, first) + distance(first, second) + distance(second, b);
  const count = Math.max(8, Math.ceil(polygonLength / WALL_STEP));
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = index / count, u = 1 - t;
    return { x: u ** 3 * a.x + 3 * u ** 2 * t * first.x + 3 * u * t ** 2 * second.x + t ** 3 * b.x,
      y: u ** 3 * a.y + 3 * u ** 2 * t * first.y + 3 * u * t ** 2 * second.y + t ** 3 * b.y };
  });
}

function unitVector(vector) {
  const length = Math.hypot(vector.x, vector.y);
  return length > 1e-9 ? { x: vector.x / length, y: vector.y / length } : { x: 1, y: 0 };
}

function curvedPassage(a, crossing, b, startTangent, endTangent) {
  // Every logical edge still passes through its Voronoi doorway. Endpoint
  // tangents follow adjacent topology so degree-two waypoints join smoothly
  // instead of becoming a sequence of swollen, hard-angled tube junctions.
  const chord = unitVector({ x: b.x - a.x, y: b.y - a.y });
  const before = { x: crossing.x - a.x, y: crossing.y - a.y };
  const after = { x: b.x - crossing.x, y: b.y - crossing.y };
  const start = unitVector(startTangent), end = unitVector(endTangent);
  const startDirection = start.x * before.x + start.y * before.y > 0.1 * Math.hypot(before.x, before.y) ? start : chord;
  const endDirection = end.x * after.x + end.y * after.y > 0.1 * Math.hypot(after.x, after.y) ? end : chord;
  // Keep one shared tangent at the exact logical doorway so the two cubic
  // pieces cannot form a small kink and inflate the rendered passage there.
  const crossingTangent = chord;
  const handleStart = Math.min(Math.hypot(before.x, before.y) * 0.28, 0.06);
  const handleEnd = Math.min(Math.hypot(after.x, after.y) * 0.28, 0.06);
  // The Voronoi doorway sits between the two logical regions. Short handles
  // here created tight S-bends whose distance-field tubes flared beyond the
  // nominal corridor width. Longer doorway handles keep the passage flowing
  // through its doorway while preserving the fixed-width tube construction.
  const handleCrossingBefore = Math.min(Math.hypot(before.x, before.y) * 0.7, 0.11);
  const handleCrossingAfter = Math.min(Math.hypot(after.x, after.y) * 0.7, 0.11);
  const first = cubicPoints(a,
    { x: a.x + startDirection.x * handleStart, y: a.y + startDirection.y * handleStart },
    { x: crossing.x - crossingTangent.x * handleCrossingBefore, y: crossing.y - crossingTangent.y * handleCrossingBefore },
    crossing);
  const second = cubicPoints(crossing,
    { x: crossing.x + crossingTangent.x * handleCrossingAfter, y: crossing.y + crossingTangent.y * handleCrossingAfter },
    { x: b.x - endDirection.x * handleEnd, y: b.y - endDirection.y * handleEnd },
    b);
  return [...first, ...second.slice(1)];
}

function passageEndpointTangents(edge, nodes, graph) {
  const vector = (from, to) => unitVector({ x: nodes[to].x - nodes[from].x, y: nodes[to].y - nodes[from].y });
  const startOther = graph[edge.a].find(node => node !== edge.b);
  const endOther = graph[edge.b].find(node => node !== edge.a);
  const startTangent = graph[edge.a].length === 2 && startOther !== undefined
    ? vector(startOther, edge.b) : vector(edge.a, edge.b);
  const endTangent = graph[edge.b].length === 2 && endOther !== undefined
    ? vector(edge.a, endOther) : vector(edge.a, edge.b);
  return { startTangent, endTangent };
}

function shapedTopologyEdges(topology, nodes) {
  const edges = topology.edges.map(edge => {
    const { startTangent, endTangent } = passageEndpointTangents(edge, nodes, topology.graph);
    const points = curvedPassage(nodes[edge.a], edge.doorPoint, nodes[edge.b], startTangent, endTangent);
    return { ...edge, points, length: polylineLength(points) };
  });
  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index];
    for (const point of edge.points) if (nearestBoundary(point).distance < MIN_RIM_CENTERLINE_CLEARANCE) return null;
    for (let otherIndex = 0; otherIndex < index; otherIndex++) {
      const other = edges[otherIndex];
      if (edge.a === other.a || edge.a === other.b || edge.b === other.a || edge.b === other.b) continue;
      if (pathsDistance(edge.points, other.points) < MIN_CENTERLINE_CLEARANCE) return null;
    }
  }
  return edges;
}

function segmentDistance(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (abC * abD <= 0 && cdA * cdB <= 0) return 0;
  return Math.sqrt(Math.min(pointSegmentDistanceSquared(a, c, d), pointSegmentDistanceSquared(b, c, d),
    pointSegmentDistanceSquared(c, a, b), pointSegmentDistanceSquared(d, a, b)));
}

function pathsDistance(first, second) {
  const aStride = Math.max(1, Math.floor(first.length / 10)), bStride = Math.max(1, Math.floor(second.length / 10));
  let best = Infinity;
  for (let a = 1; a < first.length; a += aStride) for (let b = 1; b < second.length; b += bStride) {
    best = Math.min(best, segmentDistance(first[a - aStride] ?? first[0], first[a], second[b - bStride] ?? second[0], second[b]));
    if (best < MIN_CENTERLINE_CLEARANCE) return best;
  }
  return best;
}

function pointAtDistance(points, target) {
  let travelled = 0;
  for (let index = 1; index < points.length; index++) {
    const length = distance(points[index - 1], points[index]);
    if (travelled + length >= target || index === points.length - 1) return mix(points[index - 1], points[index], length ? (target - travelled) / length : 0);
    travelled += length;
  }
  return copy(points.at(-1));
}

function splitPolyline(points, fromDistance, toDistance) {
  const result = [];
  const appendRange = (startDistance, endDistance) => {
    if (endDistance - startDistance < 0.0001) return;
    const part = [pointAtDistance(points, startDistance)]; let travelled = 0;
    for (let index = 1; index < points.length; index++) {
      travelled += distance(points[index - 1], points[index]);
      if (travelled > startDistance + 1e-8 && travelled < endDistance - 1e-8) part.push(copy(points[index]));
    }
    part.push(pointAtDistance(points, endDistance));
    if (part.length > 1) result.push(part);
  };
  appendRange(0, fromDistance);
  appendRange(toDistance, polylineLength(points));
  return result;
}

function createWallIndex(polylines, binSize = BIN_SIZE, padding = 0) {
  const bins = new Map(), segments = [];
  for (const wall of polylines) for (let index = 1; index < wall.points.length; index++) {
    const a = wall.points[index - 1], b = wall.points[index];
    const segment = { a, b, wallId: wall.wallId, wallType: wall.wallType, wallHalfWidth: wall.wallHalfWidth,
      geometryMargin: wall.geometryMargin, queryPadding: padding + wall.wallHalfWidth + wall.geometryMargin };
    segments.push(segment);
    const minX = Math.floor((Math.min(a.x, b.x) - segment.queryPadding) / binSize), maxX = Math.floor((Math.max(a.x, b.x) + segment.queryPadding) / binSize);
    const minY = Math.floor((Math.min(a.y, b.y) - segment.queryPadding) / binSize), maxY = Math.floor((Math.max(a.y, b.y) + segment.queryPadding) / binSize);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
    }
  }
  const around = (point, radius) => {
    const minX = Math.floor((point.x - radius) / binSize), maxX = Math.floor((point.x + radius) / binSize);
    const minY = Math.floor((point.y - radius) / binSize), maxY = Math.floor((point.y + radius) / binSize), seen = new Set(), found = [];
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
      if (!seen.has(segment)) { seen.add(segment); found.push(segment); }
    }
    return found;
  };
  const nearest = (point, radius = 0.3) => {
    let best = Infinity, result = null;
    for (const segment of around(point, radius)) {
      const d = Math.sqrt(pointSegmentDistanceSquared(point, segment.a, segment.b));
      if (d < best) { best = d; result = { segment, centerDistance: d }; }
    }
    return result;
  };
  return {
    segments,
    nearest,
    hasClearance(point, tolerance = 0) {
      const queryRadius = MOVING_FOOTPRINT + Math.max(INTERNAL_WALL_HALF_WIDTH, OUTER_WALL_HALF_WIDTH) + GEOMETRY_MARGIN + 0.015;
      for (const segment of around(point, queryRadius)) {
        const required = MOVING_FOOTPRINT + segment.wallHalfWidth + segment.geometryMargin - tolerance;
        if (pointSegmentDistanceSquared(point, segment.a, segment.b) < required * required) return false;
      }
      return true;
    },
  };
}

function buildSites(random) {
  const rotation = (random() - 0.5) * 0.08, cos = Math.cos(rotation), sin = Math.sin(rotation), sites = [];
  for (let row = -5; row <= 5; row++) for (let column = -7; column <= 7; column++) {
    const x = SITE_SPACING * (column + row / 2), y = SITE_SPACING * Math.sqrt(3) / 2 * row;
    const phase = row * 0.61 + column * 0.37;
    const point = { x: x * cos - y * sin + Math.sin(phase) * SITE_JITTER + (random() - 0.5) * SITE_JITTER,
      y: x * sin + y * cos + Math.cos(phase * 1.17) * SITE_JITTER + (random() - 0.5) * SITE_JITTER };
    if (!pointInPolygon(point)) continue;
    const boundary = nearestBoundary(point);
    if (boundary.distance < SITE_BOUNDARY_MARGIN) continue;
    sites.push({ id: sites.length, x: point.x, y: point.y, boundaryDistance: boundary.distance });
  }
  if (sites.length < 8 || sites.length > 36) return null;
  const allWalls = [];
  for (let first = 0; first < sites.length; first++) for (let second = first + 1; second < sites.length; second++) {
    const pieces = clippedVoronoiFace(sites[first], sites[second], sites);
    if (pieces.length > 1) continue; // Discard split concave-domain adjacencies; never join them invisibly.
    const raw = pieces[0];
    if (!raw) continue;
    const length = distance(raw[0], raw[1]);
    if (length < 0.035) continue;
    const direction = (random() - 0.5) * 0.01;
    const wallPoints = curvedWall(raw, direction);
    allWalls.push({ id: allWalls.length, a: first, b: second, wallPoints, wallLength: polylineLength(wallPoints),
      bend: direction, eligible: polylineLength(wallPoints) >= 0.035 });
  }
  const candidates = allWalls.filter(wall => wall.eligible).map(wall => {
    const doorPoint = pointAtDistance(wall.wallPoints, wall.wallLength / 2);
    const a = sites[wall.a], b = sites[wall.b];
    const points = curvedPassage(a, doorPoint, b, { x: b.x - a.x, y: b.y - a.y }, { x: b.x - a.x, y: b.y - a.y });
    return { ...wall, doorPoint, points, length: polylineLength(points), corridorWidth: CORRIDOR_WIDTH };
  }).filter(edge => {
    // The maze outline can clip the tube where a chord cuts close to a lobe
    // or the notch. Reject that edge rather than creating a tapered passage.
    const stride = 1;
    for (let index = 0; index < edge.points.length; index += stride)
      if (nearestBoundary(edge.points[index]).distance < MIN_RIM_CENTERLINE_CLEARANCE) return false;
    return nearestBoundary(edge.points.at(-1)).distance >= MIN_RIM_CENTERLINE_CLEARANCE;
  });
  const separated = [];
  for (const edge of candidates) {
    const overlaps = separated.some(other => edge.a !== other.a && edge.a !== other.b && edge.b !== other.a && edge.b !== other.b
      && pathsDistance(edge.points, other.points) < MIN_CENTERLINE_CLEARANCE);
    if (!overlaps) separated.push(edge);
  }
  return { sites, allWalls, candidates: separated };
}

function buildTopology(nodes, candidates, random, terminalNodeIds = []) {
  if (!nodes.length || !candidates.length) return null;
  // Multiple inexpensive graph trials on one scaffold avoid throwing away a
  // well-spaced layout merely because one random spanning tree leaves too few
  // degree slots for the requested controlled cycle budget.
  for (let trial = 0; trial < 8; trial++) {
    const forcedExitNode = terminalNodeIds.length ? terminalNodeIds[Math.floor(random() * terminalNodeIds.length)] : null;
    const parent = nodes.map((_, id) => id), degree = nodes.map(() => 0), tree = [];
    const graph = nodes.map(() => []);
    const find = id => { while (parent[id] !== id) { parent[id] = parent[parent[id]]; id = parent[id]; } return id; };
    const ordered = [...candidates];
    for (let index = ordered.length - 1; index > 0; index--) { const other = Math.floor(random() * (index + 1)); [ordered[index], ordered[other]] = [ordered[other], ordered[index]]; }
    for (const edge of ordered) {
      const rootA = find(edge.a), rootB = find(edge.b);
      if (rootA === rootB || degree[edge.a] >= 3 || degree[edge.b] >= 3
        || ((edge.a === forcedExitNode || edge.b === forcedExitNode) && degree[forcedExitNode] >= 1)) continue;
      parent[rootA] = rootB; degree[edge.a]++; degree[edge.b]++; tree.push(edge);
      graph[edge.a].push(edge.b); graph[edge.b].push(edge.a);
    }
    if (tree.length !== nodes.length - 1) continue;
    const opened = [...tree], openedIds = new Set(tree.map(edge => edge.id));
    const cycleLength = target => {
      const graph = nodes.map(() => []);
      for (const edge of opened) { graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); }
      const queue = [target.a], depths = new Map([[target.a, 0]]);
      for (let index = 0; index < queue.length; index++) {
        const current = queue[index]; if (current === target.b) return depths.get(current);
        for (const next of graph[current]) if (!depths.has(next)) { depths.set(next, depths.get(current) + 1); queue.push(next); }
      }
      return Infinity;
    };
    let failed = false;
    for (let loop = 0; loop < TARGET_CYCLE_RANK; loop++) {
      const possible = ordered.filter(edge => !openedIds.has(edge.id) && edge.a !== forcedExitNode && edge.b !== forcedExitNode
        && degree[edge.a] < 3 && degree[edge.b] < 3)
        .map(edge => ({ edge, length: cycleLength(edge) })).filter(item => item.length >= 3);
      if (!possible.length) { failed = true; break; }
      const longest = Math.max(...possible.map(item => item.length));
      const pool = possible.filter(item => item.length >= longest - 1);
      const chosen = pool[Math.floor(random() * pool.length)].edge;
      opened.push(chosen); openedIds.add(chosen.id); degree[chosen.a]++; degree[chosen.b]++;
      graph[chosen.a].push(chosen.b); graph[chosen.b].push(chosen.a);
    }
    if (failed) continue;
    if (forcedExitNode !== null && degree[forcedExitNode] !== 1) continue;
    return { edges: opened, graph, degree, cycleRank: opened.length - nodes.length + 1,
      terminalNode: forcedExitNode, topologyTrials: trial + 1 };
  }
  return null;
}

function minimumCycleLength(graph, edges) {
  let shortest = Infinity;
  for (const excluded of edges) {
    const queue = [[excluded.a, 0]], reached = new Set([excluded.a]);
    for (let index = 0; index < queue.length; index++) {
      const [node, depth] = queue[index];
      if (node === excluded.b) { shortest = Math.min(shortest, depth + 1); break; }
      for (const next of graph[node]) if (!reached.has(next)
        && !((node === excluded.a && next === excluded.b) || (node === excluded.b && next === excluded.a))) {
        reached.add(next); queue.push([next, depth + 1]);
      }
    }
  }
  return shortest;
}

function shortestPath(start, finish, graph, edges) {
  const weights = new Map(edges.map(edge => [edgeKey(edge.a, edge.b), edge.length]));
  const distances = graph.map(() => Infinity), previous = graph.map(() => null), visited = new Set();
  distances[start] = 0;
  while (visited.size < graph.length) {
    let current = -1;
    for (let node = 0; node < graph.length; node++) if (!visited.has(node) && (current < 0 || distances[node] < distances[current])) current = node;
    if (current < 0 || !Number.isFinite(distances[current]) || current === finish) break;
    visited.add(current);
    for (const next of graph[current]) {
      const candidate = distances[current] + weights.get(edgeKey(current, next));
      if (candidate < distances[next]) { distances[next] = candidate; previous[next] = current; }
    }
  }
  if (!Number.isFinite(distances[finish])) return null;
  const path = [];
  for (let node = finish; node !== null; node = previous[node]) path.push(node);
  return { nodes: path.reverse(), length: distances[finish] };
}

function branchMetrics(path, graph, edges) {
  const route = new Set(path), seen = new Set(route), weights = new Map(edges.map(edge => [edgeKey(edge.a, edge.b), edge.length]));
  const meaningfulDecisions = path.slice(1, -1).filter(node => graph[node].length >= 3 && graph[node].some(next => !route.has(next))).length;
  const branches = [];
  for (let id = 0; id < graph.length; id++) {
    if (seen.has(id)) continue;
    const queue = [id], members = []; seen.add(id);
    for (let index = 0; index < queue.length; index++) { const node = queue[index]; members.push(node);
      for (const next of graph[node]) if (!seen.has(next)) { seen.add(next); queue.push(next); } }
    const memberSet = new Set(members), branchEdges = edges.filter(edge => memberSet.has(edge.a) && memberSet.has(edge.b));
    const length = branchEdges.reduce((sum, edge) => sum + edge.length, 0), depths = new Map();
    for (const node of members) for (const next of graph[node]) if (route.has(next)) depths.set(node, Math.min(depths.get(node) ?? Infinity, weights.get(edgeKey(node, next))));
    const settled = new Set();
    while (true) {
      let current = -1, best = Infinity;
      for (const [node, value] of depths) if (!settled.has(node) && value < best) { current = node; best = value; }
      if (current < 0) break;
      settled.add(current);
      for (const next of graph[current]) if (memberSet.has(next) && !settled.has(next)) {
        const candidate = best + weights.get(edgeKey(current, next));
        if (candidate < (depths.get(next) ?? Infinity)) depths.set(next, candidate);
      }
    }
    branches.push({ nodes: members.length, length, depth: Math.max(0, ...depths.values()) });
  }
  branches.sort((a, b) => b.length - a.length);
  const edgeWeights = new Map(edges.map(edge => [edgeKey(edge.a, edge.b), edge.length]));
  const solutionLength = path.slice(1).reduce((sum, node, index) => sum + edgeWeights.get(edgeKey(path[index], node)), 0);
  return { meaningfulDecisions, routeJunctions: path.slice(1, -1).filter(node => graph[node].length >= 3).length,
    optionalBranches: branches.length, largestOptionalBranch: branches[0]?.length ?? 0,
    largestOptionalDepth: branches[0]?.depth ?? 0, deadEnds: graph.filter(row => row.length === 1).length, solutionLength };
}

function linePoints(a, b, step = 0.006) {
  const count = Math.max(1, Math.ceil(distance(a, b) / step));
  return Array.from({ length: count + 1 }, (_, index) => mix(a, b, index / count));
}

function portalCenterline(portal) {
  const outside = { x: portal.position.x + portal.direction.x * OUTSIDE_CENTERLINE_EXTENSION,
    y: portal.position.y + portal.direction.y * OUTSIDE_CENTERLINE_EXTENSION };
  return [...portal.points.map(copy), ...linePoints(portal.position, outside).slice(1)];
}

function connectorFor(node, nodes) {
  const boundary = nearestBoundary(node), length = boundary.distance;
  if (length < 0.04 || length > 0.36) return null;
  const notch = heartBoundaryPoint(0), tip = heartBoundaryPoint(Math.PI);
  if (distance(boundary.point, notch) < 0.18 || distance(boundary.point, tip) < 0.18) return null;
  const connectorDirection = { x: (boundary.point.x - node.x) / length, y: (boundary.point.y - node.y) / length };
  // Keep the final portal approach close to the local boundary normal. A
  // shallow approach clips the fixed-width tube against the silhouette and
  // creates a narrow, misleading pinch before the opening.
  if (connectorDirection.x * boundary.outward.x + connectorDirection.y * boundary.outward.y < 0.94) return null;
  const points = linePoints(node, boundary.point);
  for (const point of points) {
    if (!pointInPolygon(point)) return null;
    const nearestSite = nodes.reduce((best, candidate) => distance(point, candidate) < distance(point, best) ? candidate : best, nodes[0]);
    if (nearestSite.id !== node.id) return null;
  }
  return { nodeId: node.id, position: copy(boundary.point), t: boundary.t, direction: copy(boundary.outward), tangent: copy(boundary.tangent),
    connectorDirection, points, outside: { x: boundary.point.x + boundary.outward.x * OUTSIDE_DISTANCE, y: boundary.point.y + boundary.outward.y * OUTSIDE_DISTANCE } };
}

function chooseEndpoints(nodes, topology, random, availableConnectors = null) {
  const entrances = availableConnectors ?? nodes.map(site => connectorFor(site, nodes)).filter(Boolean);
  const exits = entrances.filter(connector => topology.graph[connector.nodeId].length === 1
    && (topology.terminalNode === undefined || topology.terminalNode === null || connector.nodeId === topology.terminalNode));
  const pairs = [];
  for (const entrance of entrances) for (const exit of exits) {
    if (entrance.nodeId === exit.nodeId) continue;
    const separation = distance(entrance.position, exit.position);
    if (separation < MIN_ENDPOINT_SEPARATION) continue;
    const angularGap = angularSeparation(entrance.position, exit.position);
    if (angularGap < MIN_ENDPOINT_ANGULAR_SEPARATION) continue;
    const route = shortestPath(entrance.nodeId, exit.nodeId, topology.graph, topology.edges);
    if (!route) continue;
    const quality = branchMetrics(route.nodes, topology.graph, topology.edges);
    quality.solutionLength += entrance.points.length ? polylineLength(entrance.points) + polylineLength(exit.points) : 0;
    quality.endpointSeparation = separation; quality.angularSeparation = angularGap;
    quality.meetsMinimums = quality.solutionLength >= MIN_SOLUTION_LENGTH && quality.meaningfulDecisions >= MIN_MEANINGFUL_DECISIONS
      && quality.optionalBranches >= MIN_OPTIONAL_BRANCHES && quality.largestOptionalDepth >= MIN_OPTIONAL_BRANCH_DEPTH;
    quality.score = quality.meaningfulDecisions * 2 + Math.min(quality.solutionLength, 5) * 0.8
      + Math.min(quality.largestOptionalDepth, 1.5) * 0.6 + Math.min(separation, 2) * 0.5;
    pairs.push({ entrance, exit, route, quality });
  }
  if (!pairs.length) return null;
  pairs.sort((a, b) => b.quality.score - a.quality.score);
  const eligible = pairs.filter(pair => pair.quality.meetsMinimums);
  if (!eligible.length) return { bestQuality: pairs[0].quality };
  const pool = eligible.filter(pair => pair.quality.score >= eligible[0].quality.score * 0.9);
  return { selected: pool[Math.floor(random() * pool.length)], bestQuality: eligible[0].quality };
}

function svgPoint(point, size = 400) {
  const scale = size / (2 * VIEW_RADIUS);
  return { x: (point.x + VIEW_RADIUS) * scale, y: (point.y + VIEW_RADIUS) * scale };
}

function pathData(points) {
  return points.map((point, index) => { const p = svgPoint(point); return `${index ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join('');
}

function boundaryWall(portals) {
  const paths = [], polylines = [];
  let current = [];
  const nearPortal = point => portals.some(portal => distance(point, portal.position) < PORTAL_HALF_WIDTH);
  for (let index = 0; index < OUTER_POLYGON.length; index++) {
    const a = OUTER_POLYGON[index], b = OUTER_POLYGON[(index + 1) % OUTER_POLYGON.length], middle = mix(a, b, 0.5);
    if (nearPortal(middle)) { if (current.length > 1) paths.push(pathData(current)); current = []; continue; }
    if (!current.length) current.push(copy(a));
    current.push(copy(b));
  }
  if (current.length > 1) paths.push(pathData(current));
  // Join the two runs that meet at polygon sample zero. Preserve traversal
  // order: the final run reaches zero, then the first run continues from it.
  if (paths.length > 1 && !nearPortal(OUTER_POLYGON[0])) {
    const first = paths.shift(), last = paths.pop();
    paths.push(last + first.replace(/^M[^L]+/, ''));
  }
  let segmentId = 0;
  for (const d of paths) {
    const points = readPath(d);
    polylines.push({ points, wallId: `heart-rim-${segmentId++}`, wallType: 'outer-boundary', wallHalfWidth: OUTER_WALL_HALF_WIDTH, geometryMargin: GEOMETRY_MARGIN });
  }
  return { paths, polylines };
}

function readPath(d) {
  const points = [];
  for (const match of d.matchAll(/([ML])(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
    const x = Number(match[2]) / (400 / (2 * VIEW_RADIUS)) - VIEW_RADIUS;
    const y = Number(match[3]) / (400 / (2 * VIEW_RADIUS)) - VIEW_RADIUS;
    points.push({ x, y });
  }
  return points;
}

function createCenterlineIndex(polylines, binSize = 0.10) {
  const bins = new Map(), segments = [];
  for (let lineId = 0; lineId < polylines.length; lineId++) {
    const points = polylines[lineId];
    for (let index = 1; index < points.length; index++) {
      const segment = { a: points[index - 1], b: points[index], lineId, id: segments.length };
      segments.push(segment);
      const minX = Math.floor((Math.min(segment.a.x, segment.b.x) - 0.1) / binSize), maxX = Math.floor((Math.max(segment.a.x, segment.b.x) + 0.1) / binSize);
      const minY = Math.floor((Math.min(segment.a.y, segment.b.y) - 0.1) / binSize), maxY = Math.floor((Math.max(segment.a.y, segment.b.y) + 0.1) / binSize);
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
        const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
      }
    }
  }
  const visited = new Uint32Array(segments.length);
  let queryId = 0;
  const distanceXY = (xValue, yValue, radius = 0.11) => {
    queryId = (queryId + 1) >>> 0;
    if (queryId === 0) { visited.fill(0); queryId = 1; }
    const minX = Math.floor((xValue - radius) / binSize), maxX = Math.floor((xValue + radius) / binSize);
    const minY = Math.floor((yValue - radius) / binSize), maxY = Math.floor((yValue + radius) / binSize);
    let nearestSquared = Infinity;
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
      if (visited[segment.id] === queryId) continue;
      visited[segment.id] = queryId;
      nearestSquared = Math.min(nearestSquared, pointSegmentDistanceSquaredXY(xValue, yValue, segment.a, segment.b));
    }
    return Math.sqrt(nearestSquared);
  };
  return {
    segments,
    distance(point, radius = 0.11) {
      return distanceXY(point.x, point.y, radius);
    },
    distanceXY,
  };
}

function clipSegmentToHeart(a, b) {
  const index = polygonIndex(OUTER_POLYGON), candidates = new Set(), size = index.edgeBinSize;
  const minX = Math.floor(Math.min(a.x, b.x) / size), maxX = Math.floor(Math.max(a.x, b.x) / size);
  const minY = Math.floor(Math.min(a.y, b.y) / size), maxY = Math.floor(Math.max(a.y, b.y) / size);
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++)
    for (const edge of index.edgeBins.get(`${x},${y}`) ?? []) candidates.add(edge);
  const breaks = [0, 1];
  for (const edge of candidates) {
    const c = OUTER_POLYGON[edge], d = OUTER_POLYGON[(edge + 1) % OUTER_POLYGON.length];
    const t = lineSegmentIntersectionParameter(a, b, c, d);
    if (t !== null) breaks.push(t);
  }
  breaks.sort((left, right) => left - right);
  const unique = breaks.filter((value, id) => !id || value - breaks[id - 1] > 1e-8), pieces = [];
  for (let index = 1; index < unique.length; index++) {
    const from = unique[index - 1], to = unique[index];
    if (to - from < 1e-8 || !pointInPolygon(mix(a, b, (from + to) / 2))) continue;
    pieces.push([mix(a, b, from), mix(a, b, to)]);
  }
  return pieces;
}

function makeCorridorContours(centerlineIndex, junctionRegions) {
  // Derive the raster domain from the actual silhouette. The former fixed
  // upper bound stopped at y=-0.48 and clipped the outer-lobe corridor walls
  // before they reached the heart boundary, creating apparent wide openings
  // and an actual rendered-wall/collision-boundary mismatch.
  const step = CONTOUR_STEP, minX = OUTER_BOUNDS.minX - step, maxX = OUTER_BOUNDS.maxX + step;
  const minY = OUTER_BOUNDS.minY - step, maxY = OUTER_BOUNDS.maxY + step;
  const columns = Math.ceil((maxX - minX) / step), rows = Math.ceil((maxY - minY) / step), stride = columns + 1;
  const field = new Float32Array((rows + 1) * stride), outsideValue = HALF_WIDTH + step * 2;
  for (let y = 0; y <= rows; y++) {
    const yValue = minY + y * step;
    for (let x = 0; x <= columns; x++) {
      const xValue = minX + x * step, index = y * stride + x;
      let signedDistance = centerlineIndex.distanceXY(xValue, yValue, HALF_WIDTH + step * 2) - HALF_WIDTH;
      for (const junction of junctionRegions) signedDistance = Math.min(signedDistance,
        Math.hypot(xValue - junction.center.x, yValue - junction.center.y) - junction.radius);
      field[index] = Number.isFinite(signedDistance) ? signedDistance : outsideValue;
    }
  }
  const contourSegments = [];
  const interpolate = (a, b, va, vb) => {
    const ratio = Math.max(0, Math.min(1, va / (va - vb)));
    return mix(a, b, ratio);
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const x0 = minX + x * step, x1 = x0 + step, y0 = minY + y * step, y1 = y0 + step;
    const values = [field[y * stride + x], field[y * stride + x + 1], field[(y + 1) * stride + x + 1], field[(y + 1) * stride + x]];
    if (values.every(value => value > 0) || values.every(value => value <= 0)) continue;
    const points = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    const crossings = [];
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      if ((values[side] <= 0) !== (values[next] <= 0)) crossings.push(interpolate(points[side], points[next], values[side], values[next]));
    }
    let pairs = [];
    if (crossings.length === 2) pairs = [[crossings[0], crossings[1]]];
    else if (crossings.length === 4) {
      const center = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const inside = centerlineIndex.distance(center, HALF_WIDTH + step) <= HALF_WIDTH
        || junctionRegions.some(junction => distance(center, junction.center) <= junction.radius);
      // Resolve the saddle from BOTH the center and top-left signs. A generic
      // inside/outside pairing flips the diagonal cases and can put a rendered
      // wall through an open corridor even though the distance field is sound.
      const topLeftInside = values[0] <= 0;
      const sameDiagonal = inside === topLeftInside;
      pairs = sameDiagonal ? [[crossings[0], crossings[1]], [crossings[2], crossings[3]]]
        : [[crossings[0], crossings[3]], [crossings[1], crossings[2]]];
    }
    for (const [a, b] of pairs) {
      for (const clipped of clipSegmentToHeart(a, b)) if (distance(clipped[0], clipped[1]) > 1e-7) contourSegments.push(clipped);
    }
  }
  return contourSegments;
}

function buildTubeWallGeometry(centerlineEdges, portals, junctionRegions) {
  const centerlineIndex = createCenterlineIndex(centerlineEdges);
  const contours = makeCorridorContours(centerlineIndex, junctionRegions);
  // SVG path coordinates are emitted at hundredth-pixel precision. Hydrate
  // those exact serialized points back into world space before constructing
  // collision segments, so collision never blocks at a subtly different
  // full-precision boundary than the player can see.
  const svgWallPaths = [contours.map(([a, b]) => pathData([a, b])).join('')];
  const renderedContours = contours.map(([a, b]) => readPath(pathData([a, b])));
  const internalWalls = renderedContours.map((points, id) => ({ points, wallId: `heart-corridor-contour-${id}`,
    wallType: 'internal-corridor-boundary', wallHalfWidth: INTERNAL_WALL_HALF_WIDTH, geometryMargin: GEOMETRY_MARGIN }));
  const rim = boundaryWall(portals), wallPolylines = [...internalWalls, ...rim.polylines];
  const collisionSegments = [];
  for (const wall of wallPolylines) for (let index = 1; index < wall.points.length; index++) collisionSegments.push({
    a: copy(wall.points[index - 1]), b: copy(wall.points[index]), wallId: wall.wallId, wallType: wall.wallType,
    wallHalfWidth: wall.wallHalfWidth, geometryMargin: wall.geometryMargin,
  });
  return { wallPolylines, collisionSegments, centerlineIndex, svgWallPaths, svgBoundaryPaths: rim.paths,
    contourSegmentCount: contours.length };
}

function pointAndTangentAtDistance(points, target) {
  let travelled = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index], length = distance(a, b);
    if (travelled + length >= target || index === points.length - 1) {
      if (!length) return null;
      const t = Math.max(0, Math.min(1, (target - travelled) / length));
      return { point: mix(a, b, t), tangent: { x: (b.x - a.x) / length, y: (b.y - a.y) / length } };
    }
    travelled += length;
  }
  return null;
}

function raySegmentDistance(origin, direction, a, b) {
  const sx = b.x - a.x, sy = b.y - a.y, qx = a.x - origin.x, qy = a.y - origin.y;
  const denominator = direction.x * sy - direction.y * sx;
  if (Math.abs(denominator) < 1e-12) return Infinity;
  const along = (qx * sy - qy * sx) / denominator, across = (qx * direction.y - qy * direction.x) / denominator;
  return along >= -1e-8 && across >= -1e-8 && across <= 1 + 1e-8 ? Math.max(0, along) : Infinity;
}

function measureOrdinaryCorridors(edges, nodes, graph, wallPolylines) {
  // The heart's exterior is an authoritative wall too. A centerline near the
  // silhouette can have one passage side defined by that rim, so excluding it
  // made otherwise valid width samples disappear or overstate open width.
  const wallSegments = wallPolylines
    .flatMap(wall => wall.points.slice(1).map((point, index) => ({ a: wall.points[index], b: point })));
  const measurements = [];
  for (const edge of edges) {
    const total = polylineLength(edge.points);
    for (const fraction of [0.5]) {
      const sample = pointAndTangentAtDistance(edge.points, total * fraction);
      if (!sample || Math.min(distance(sample.point, nodes[edge.a]), distance(sample.point, nodes[edge.b])) < 0.09) continue;
      const normal = { x: -sample.tangent.y, y: sample.tangent.x };
      let left = Infinity, right = Infinity;
      for (const segment of wallSegments) {
        left = Math.min(left, raySegmentDistance(sample.point, normal, segment.a, segment.b));
        right = Math.min(right, raySegmentDistance(sample.point, { x: -normal.x, y: -normal.y }, segment.a, segment.b));
      }
      if (!Number.isFinite(left + right)) continue;
      const width = left + right, usableCenterWidth = width - 2 * (MARKER_RADIUS + INTERNAL_WALL_HALF_WIDTH + GEOMETRY_MARGIN);
      measurements.push({ edgeId: edge.id, fraction, width, left, right, usableCenterWidth,
        point: copy(sample.point), tangent: copy(sample.tangent), junction: false,
        nodeDegree: Math.max(graph[edge.a].length, graph[edge.b].length) });
    }
  }
  return measurements;
}

function exitUsableHalfWidth() { return OUTER_OPENING_WIDTH / 2 - REQUIRED_OUTER_CLEARANCE; }

function inExitLane(point, exit, max = OUTSIDE_DISTANCE + 0.005) {
  const dx = point.x - exit.position.x, dy = point.y - exit.position.y;
  const along = dx * exit.direction.x + dy * exit.direction.y, across = Math.abs(dx * exit.direction.y - dy * exit.direction.x);
  return along >= -0.03 && along <= max && across <= exitUsableHalfWidth();
}

function attachGeometry(maze) {
  const geometry = maze.geometry;
  geometry.wallIndex = createWallIndex(geometry.wallPolylines.map(wall => wall));
  geometry.centerlineIndex = createCenterlineIndex(geometry.centerlineEdges);
  geometry.nearestWallAt = (point, radius = 0.25) => {
    const nearest = geometry.wallIndex.nearest(point, radius), wall = nearest?.segment;
    return wall ? { wallId: wall.wallId, wallType: wall.wallType, wallCenterDistance: nearest.centerDistance,
      wallSurfaceDistance: nearest.centerDistance - wall.wallHalfWidth, wallHalfWidth: wall.wallHalfWidth,
      geometryMargin: wall.geometryMargin, requiredCenterClearance: MOVING_FOOTPRINT + wall.wallHalfWidth + wall.geometryMargin } : null;
  };
  geometry.clearanceAt = point => {
    const wall = geometry.nearestWallAt(point);
    return { effectiveWallClearance: wall ? wall.wallSurfaceDistance - wall.geometryMargin : Infinity,
      nearestWall: wall, markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, minimumUsableCenterWidth: geometry.minimumUsableCenterWidth };
  };
  geometry.distanceToPassage = point => geometry.centerlineIndex.distance(point, 0.5);
  geometry.isLegalPoint = (point, tolerance = 0) => {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
    const inHeart = pointInPolygon(point, geometry.boundaryPolygon), inExit = inExitLane(point, maze.exit);
    if (!inHeart && !inExit) return false;
    const passageDistance = geometry.centerlineIndex.distance(point, HALF_WIDTH + CONTOUR_STEP * 2);
    if (!Number.isFinite(passageDistance) || passageDistance > HALF_WIDTH + tolerance) return false;
    return geometry.wallIndex.hasClearance(point, tolerance);
  };
  geometry.containsMazePoint = geometry.isLegalPoint;
  geometry.crossExit = (from, to) => {
    const exit = maze.exit;
    const before = (from.x - exit.position.x) * exit.direction.x + (from.y - exit.position.y) * exit.direction.y;
    const after = (to.x - exit.position.x) * exit.direction.x + (to.y - exit.position.y) * exit.direction.y;
    const beginsAtRim = Math.abs(before) <= 0.003 && inExitLane(from, exit, 0.003);
    if (before > 1e-7 || after <= 1e-7 || after <= before
      || (!pointInPolygon(from, geometry.boundaryPolygon) && !beginsAtRim)) return false;
    const fraction = -before / (after - before), crossing = mix(from, to, fraction);
    const across = Math.abs((crossing.x - exit.position.x) * exit.direction.y - (crossing.y - exit.position.y) * exit.direction.x);
    return across <= geometry.exitUsableHalfWidth;
  };
  return maze;
}

function selectCandidate(seed, attempt, selectionMode, profile) {
  const random = createPolarRandom((Number(seed) + Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  const scaffold = buildSites(random);
  if (!scaffold) return { rejected: 'site-scaffold' };
  const connectors = scaffold.sites.map(site => connectorFor(site, scaffold.sites)).filter(Boolean);
  const exitCandidates = connectors.filter(exit => connectors.some(entrance => entrance.nodeId !== exit.nodeId
    && distance(entrance.position, exit.position) >= MIN_ENDPOINT_SEPARATION
    && angularSeparation(entrance.position, exit.position) >= MIN_ENDPOINT_ANGULAR_SEPARATION)).map(exit => exit.nodeId);
  if (!exitCandidates.length) return { rejected: 'endpoint-sites' };
  const topology = buildTopology(scaffold.sites, scaffold.candidates, random, exitCandidates);
  if (!topology) return { rejected: 'planar-topology' };
  const smoothEdges = shapedTopologyEdges(topology, scaffold.sites);
  if (!smoothEdges) return { rejected: 'smoothed-route-clearance' };
  topology.edges = smoothEdges;
  const endpointChoice = chooseEndpoints(scaffold.sites, topology, random, connectors);
  const selected = endpointChoice?.selected;
  if (!selected) return { rejected: 'endpoint-quality', quality: endpointChoice?.bestQuality ?? null };
  const entrance = selected.entrance, exitConnector = selected.exit;
  const start = { x: entrance.position.x - entrance.connectorDirection.x * START_INSET, y: entrance.position.y - entrance.connectorDirection.y * START_INSET };
  const exit = { position: copy(exitConnector.position), direction: copy(exitConnector.direction), tangent: copy(exitConnector.tangent),
    angle: Math.atan2(exitConnector.direction.y, exitConnector.direction.x), outside: copy(exitConnector.outside), edge: 'heart-boundary', node: exitConnector.nodeId };
  const entry = { position: copy(entrance.position), direction: copy(entrance.direction), tangent: copy(entrance.tangent),
    angle: Math.atan2(entrance.direction.y, entrance.direction.x), edge: 'heart-boundary', node: entrance.nodeId };
  const centerlineEdges = [...topology.edges.map(edge => edge.points.map(copy)), portalCenterline(entrance), portalCenterline(exitConnector)];
  const junctionRegions = scaffold.sites.map((site, id) => ({ nodeId: id, center: copy(site), radius: JUNCTION_RADIUS }));
  const walls = buildTubeWallGeometry(centerlineEdges, [entrance, exitConnector], junctionRegions);
  const corridorWidthMeasurements = measureOrdinaryCorridors(topology.edges, scaffold.sites, topology.graph, walls.wallPolylines);
  const measuredWidths = corridorWidthMeasurements.map(sample => sample.width).sort((a, b) => a - b);
  const medianWidth = measuredWidths.length ? measuredWidths[Math.floor(measuredWidths.length / 2)] : 0;
  const minimumUsableCenterWidth = corridorWidthMeasurements.length
    ? Math.min(...corridorWidthMeasurements.map(sample => sample.usableCenterWidth)) : 0;
  const geometryFingerprint = fingerprint(JSON.stringify({ model: MODEL, profile: profile.id,
    sites: scaffold.sites.map(site => [site.x.toFixed(4), site.y.toFixed(4)]),
    passages: topology.edges.map(edge => edge.id).sort((a, b) => a - b), entrance: entrance.nodeId,
    exit: exitConnector.nodeId, bends: scaffold.candidates.map(edge => [edge.id, edge.bend.toFixed(5)]) }));
  const geometry = {
    model: MODEL, densityProfile: profile.id, worldViewRadius: VIEW_RADIUS, boundaryPolygon: OUTER_POLYGON.map(copy),
    boundaryCurveSamples: OUTER_POLYGON.length, corridorWidth: CORRIDOR_WIDTH, corridorHalfWidth: HALF_WIDTH, halfWidth: HALF_WIDTH,
    siteSpacing: SITE_SPACING, siteBoundaryMargin: SITE_BOUNDARY_MARGIN,
    markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, movingFootprint: MOVING_FOOTPRINT,
    internalWallHalfWidth: INTERNAL_WALL_HALF_WIDTH, outerWallHalfWidth: OUTER_WALL_HALF_WIDTH,
    requiredInternalClearance: REQUIRED_INTERNAL_CLEARANCE, requiredOuterClearance: REQUIRED_OUTER_CLEARANCE,
    minimumUsableCenterWidth, minimumMeasuredUsableCenterWidth: minimumUsableCenterWidth,
    exitUsableHalfWidth: exitUsableHalfWidth(), outerOpeningWidth: OUTER_OPENING_WIDTH,
    outsideDistance: OUTSIDE_DISTANCE, outsideCenterlineExtension: OUTSIDE_CENTERLINE_EXTENSION, startInset: START_INSET,
    geometryMargin: GEOMETRY_MARGIN, curveApproximationError: GEOMETRY_MARGIN,
    contourFieldStep: CONTOUR_STEP, contourFieldErrorBound: CONTOUR_ERROR, contourApproximationError: GEOMETRY_MARGIN,
    minimumRimCenterlineClearance: MIN_RIM_CENTERLINE_CLEARANCE, junctionRadius: JUNCTION_RADIUS,
    junctionWidthRadius: 0.15, junctionRegions,
    contourStep: CONTOUR_STEP, nominalTubeDiameter: CORRIDOR_WIDTH, tubeCoverageModel: 'fixed-diameter centerline union',
    wallPolylines: walls.wallPolylines,
    collisionSegments: walls.collisionSegments, wallPaths: walls.collisionSegments.map(segment => [segment.a, segment.b]),
    svgWallPaths: walls.svgWallPaths, svgBoundaryPaths: walls.svgBoundaryPaths, centerlineEdges,
    corridorWidthTolerance: CORRIDOR_WIDTH_TOLERANCE, corridorWidthMeasurements, contourSegmentCount: walls.contourSegmentCount,
  };
  const maze = {
    mazeFormat: 'organic', shapeId: 'heart', shapeName: 'Heart', selectionMode, seed: Number(seed) >>> 0,
    attempt: attempt + 1, width: null, height: null, cells: [], mask: null, layoutFingerprint: geometryFingerprint,
    nodes: scaffold.sites.map((site, id) => ({ ...site, degree: topology.graph[id].length })),
    edges: topology.edges.map(edge => ({ ...edge, points: edge.points.map(copy) })),
    graph: topology.graph.map(neighbors => [...neighbors]), solutionNodePath: selected.route.nodes,
    solutionEdgePath: selected.route.nodes.slice(1).map((node, index) => topology.edges.find(edge => edgeKey(edge.a, edge.b) === edgeKey(selected.route.nodes[index], node)).id),
    start, entrance: entry, exit, end: copy(exit.position), geometry,
    quality: { ...selected.quality, nodeCount: scaffold.sites.length, edgeCount: topology.edges.length,
      cycleRank: topology.cycleRank, minimumCycleLength: minimumCycleLength(topology.graph, topology.edges),
      activeCellCount: scaffold.sites.length, exitInternalDegree: topology.graph[exit.node].length,
      exitGatedCells: 0, nominalCorridorWidth: CORRIDOR_WIDTH,
      minimumUsableCenterWidth, minimumMeasuredUsableCenterWidth: minimumUsableCenterWidth,
      minimumOrdinaryCorridorWidth: measuredWidths[0],
      medianOrdinaryCorridorWidth: medianWidth, maximumOrdinaryCorridorWidth: measuredWidths.at(-1),
      corridorWidthCrossSectionCount: corridorWidthMeasurements.length, corridorWidthSamples: corridorWidthMeasurements.length,
      corridorWidthMeasurements, wallSegmentCount: walls.collisionSegments.length,
      upperLobeUse: [selected.route.nodes.some(id => mazeNodeLeft(scaffold.sites[id])), selected.route.nodes.some(id => mazeNodeRight(scaffold.sites[id]))],
      coverageEstimate: Math.min(1, centerlineEdges.reduce((total, line) => total + polylineLength(line), 0) * CORRIDOR_WIDTH / polygonArea(OUTER_POLYGON)),
      minimumCellBoundaryClearance: Math.min(...scaffold.sites.map(site => site.boundaryDistance)) },
    generationAttempts: attempt + 1, generationDurationMs: 0, unitsPerSecond: 0.42,
  };
  attachGeometry(maze);
  const validation = heartMazeValidationError(maze);
  if (validation) return { rejected: validation, candidate: maze };
  return maze;
}

function mazeNodeLeft(node) { return node.x < -0.15 && node.y < 0.05; }
function mazeNodeRight(node) { return node.x > 0.15 && node.y < 0.05; }
function polygonArea(polygon) {
  let twiceArea = 0;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twiceArea) / 2;
}

/** Procedurally generates a clipped curvilinear cell maze with fixed-width doors. */
export function createHeartMaze({ seed = 1, selectionMode = 'chosen', densityProfile = 'uniform-balanced', maxAttempts = MAX_ATTEMPTS } = {}) {
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('Heart seed and attempt limit must be integers.');
  if (!['chosen', 'surprise'].includes(selectionMode)) throw new TypeError('Heart selection mode must be chosen or surprise.');
  if (densityProfile !== 'uniform-balanced') throw new TypeError(`Unknown Heart density profile: ${densityProfile}`);
  const profile = { id: densityProfile };
  const started = globalThis.performance?.now?.() ?? Date.now();
  const rejections = {};
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const maze = selectCandidate(seed, attempt, selectionMode, profile);
    if (maze?.rejected) { rejections[maze.rejected] = (rejections[maze.rejected] ?? 0) + 1; continue; }
    if (!maze) { rejections.unknown = (rejections.unknown ?? 0) + 1; continue; }
    maze.generationDurationMs = (globalThis.performance?.now?.() ?? Date.now()) - started;
    maze.generationRejections = rejections;
    return maze;
  }
  throw new Error(`Heart seed ${seed} failed topology or geometry validation after ${maxAttempts} attempts (${JSON.stringify(rejections)}).`);
}

export function hydrateHeartMaze(serialized) {
  if (serialized?.geometry?.model !== MODEL || !Array.isArray(serialized.geometry.collisionSegments)) throw new TypeError('Serialized Heart geometry is incomplete.');
  return attachGeometry({ ...serialized, geometry: { ...serialized.geometry } });
}

export function serializeHeartMaze(maze) {
  const { wallIndex, nearestWallAt, clearanceAt, distanceToPassage, containsMazePoint, isLegalPoint, crossExit, centerlineIndex, ...geometry } = maze.geometry;
  return { ...maze, geometry };
}

export function getHeartPassagePolyline(maze, edgeId, fromNodeId) {
  const edge = maze.edges.find(candidate => candidate.id === edgeId);
  if (!edge || ![edge.a, edge.b].includes(fromNodeId)) throw new RangeError(`Heart passage ${edgeId} is not incident to node ${fromNodeId}.`);
  return edge.a === fromNodeId ? edge.points.map(copy) : [...edge.points].reverse().map(copy);
}

export function getHeartSolutionPolyline(maze) {
  const points = [copy(maze.start), ...linePoints(maze.start, maze.nodes[maze.solutionNodePath[0]]).slice(1)];
  for (let index = 1; index < maze.solutionNodePath.length; index++) {
    const from = maze.solutionNodePath[index - 1], edge = maze.edges.find(candidate => edgeKey(candidate.a, candidate.b) === edgeKey(from, maze.solutionNodePath[index]));
    const route = edge.a === from ? edge.points : [...edge.points].reverse();
    points.push(...route.slice(1).map(copy));
  }
  points.push(...linePoints(maze.nodes[maze.solutionNodePath.at(-1)], maze.exit.position).slice(1), copy(maze.exit.outside));
  return points;
}

function heartMazeValidationError(maze) {
  if (maze?.mazeFormat !== 'organic' || maze.shapeId !== 'heart' || maze.geometry?.model !== MODEL
    || !Array.isArray(maze.nodes) || maze.nodes.length < 8 || maze.nodes.length > 36
    || maze.graph?.length !== maze.nodes.length || maze.edges?.length !== maze.nodes.length - 1 + TARGET_CYCLE_RANK
    || maze.quality?.cycleRank !== TARGET_CYCLE_RANK || !maze.geometry.collisionSegments?.length) return 'invalid-metadata';
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  if (reached.size !== maze.nodes.length) return 'disconnected-graph';
  for (let node = 0; node < maze.graph.length; node++) if (new Set(maze.graph[node]).size !== maze.graph[node].length
    || maze.graph[node].some(next => !maze.graph[next]?.includes(node))) return 'nonreciprocal-graph';
  if (maze.graph[maze.exit.node].length !== 1) return 'exit-not-terminal';
  if (maze.quality.exitGatedCells !== 0) return 'exit-gated-regions';
  if (maze.quality.meaningfulDecisions < MIN_MEANINGFUL_DECISIONS) return 'too-few-decisions';
  if (maze.quality.solutionLength < MIN_SOLUTION_LENGTH) return 'solution-too-short';
  if (maze.quality.optionalBranches < MIN_OPTIONAL_BRANCHES) return 'too-few-branches';
  if (maze.quality.largestOptionalDepth < MIN_OPTIONAL_BRANCH_DEPTH) return 'branches-too-shallow';
  if (maze.geometry.corridorWidthMeasurements.length < maze.edges.length) return 'insufficient-width-samples';
  if (maze.geometry.corridorWidthMeasurements.some(sample => Math.abs(sample.width - CORRIDOR_WIDTH) > CORRIDOR_WIDTH_TOLERANCE)) return 'ordinary-corridor-width-out-of-range';
  if (maze.quality.minimumOrdinaryCorridorWidth < CORRIDOR_WIDTH - CORRIDOR_WIDTH_TOLERANCE
    || maze.quality.maximumOrdinaryCorridorWidth > CORRIDOR_WIDTH + CORRIDOR_WIDTH_TOLERANCE) return 'ordinary-corridor-width-out-of-range';
  if (maze.quality.minimumUsableCenterWidth < 0.06) return 'usable-width-too-small';
  if (maze.geometry.svgWallPaths.length !== 1) return 'missing-rendered-walls';
  if (!maze.geometry.isLegalPoint(maze.start)) {
    const inside = pointInPolygon(maze.start, maze.geometry.boundaryPolygon), centerline = maze.geometry.centerlineIndex.distance(maze.start, 0.2);
    const wall = maze.geometry.nearestWallAt(maze.start);
    return `illegal-start-${inside ? 'inside' : 'outside'}-${Number.isFinite(centerline) ? centerline.toFixed(3) : 'no-path'}-wall${wall?.wallType ?? 'none'}:${wall?.wallCenterDistance.toFixed(3) ?? 'none'}@${maze.start.x.toFixed(3)},${maze.start.y.toFixed(3)}`;
  }
  if (!maze.nodes.every(node => pointInPolygon(node, maze.geometry.boundaryPolygon))) return 'node-outside-heart';
  if (maze.edges.some(edge => edge.points.some(point => !pointInPolygon(point, maze.geometry.boundaryPolygon)))) return 'passage-outside-heart';
  const solution = getHeartSolutionPolyline(maze);
  for (let index = 1; index < solution.length; index++) {
    const steps = Math.max(1, Math.ceil(distance(solution[index - 1], solution[index]) / 0.012));
    for (let step = 0; step <= steps; step++) {
      const point = mix(solution[index - 1], solution[index], step / steps);
      if (!maze.geometry.isLegalPoint(point, 0.0005)) {
        const centerline = maze.geometry.centerlineIndex.distance(point, 0.2);
        const wall = maze.geometry.nearestWallAt(point);
        return `solution-corridor-invalid-${Number.isFinite(centerline) ? centerline.toFixed(3) : 'no-path'}-wall${wall?.wallType ?? 'none'}:${wall?.wallCenterDistance.toFixed(3) ?? 'none'}@${point.x.toFixed(3)},${point.y.toFixed(3)}`;
      }
    }
  }
  if (!maze.geometry.crossExit(mix(maze.exit.position, maze.exit.outside, -0.1), solution.at(-1))) return 'exit-crossing-invalid';
  return null;
}

export function validateHeartMaze(maze) { return heartMazeValidationError(maze) === null; }

export function heartPointToSvg(point, size = 400) { return svgPoint(point, size); }

export function heartWallGeometry(maze) {
  return { boundaries: [...maze.geometry.svgBoundaryPaths], walls: [...maze.geometry.svgWallPaths],
    entrance: { ...svgPoint(maze.entrance.position), angle: maze.entrance.angle },
    exit: { ...svgPoint(maze.exit.position), angle: maze.exit.angle }, start: svgPoint(maze.start) };
}

export const HEART_MAZE_CONSTANTS = Object.freeze({ model: MODEL, viewRadius: VIEW_RADIUS,
  corridorWidth: CORRIDOR_WIDTH, corridorWidthTolerance: CORRIDOR_WIDTH_TOLERANCE,
  siteSpacing: SITE_SPACING, siteBoundaryMargin: SITE_BOUNDARY_MARGIN,
  internalWallHalfWidth: INTERNAL_WALL_HALF_WIDTH, outerWallHalfWidth: OUTER_WALL_HALF_WIDTH,
  markerOuterRadius: MARKER_RADIUS, inkRadius: INK_RADIUS, requiredInternalClearance: REQUIRED_INTERNAL_CLEARANCE,
  requiredOuterClearance: REQUIRED_OUTER_CLEARANCE, minimumUsableCenterWidth: INTERNAL_DOOR_CENTER_RANGE,
  openingWidth: OUTER_OPENING_WIDTH, speed: 0.42, maxAttempts: MAX_ATTEMPTS, contourStep: CONTOUR_STEP, contourError: CONTOUR_ERROR,
  minimumSolutionLength: MIN_SOLUTION_LENGTH, minimumDecisions: MIN_MEANINGFUL_DECISIONS,
  targetCycleRank: TARGET_CYCLE_RANK, minimumCenterlineClearance: MIN_CENTERLINE_CLEARANCE, wallStep: WALL_STEP });

export { createHeartMaze as createShapeConformingHeartMaze, createHeartMaze as createCurrentHeartMaze, createHeartMaze as createHeartMazePhase6B };
