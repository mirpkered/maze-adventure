// Deliberately slow exhaustive reference. It uses the rendered wall polylines
// directly and scans every segment; it does not use the production spatial index.
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const visibleSegmentCache = new WeakMap();

function segmentDistance(point, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2)) : 0;
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

function insidePolygon(point, polygon) {
  let crossings = 0;
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    if ((a.y > point.y) !== (b.y > point.y)) {
      const x = a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y);
      if (x > point.x) crossings++;
    }
  }
  return crossings % 2 === 1;
}

function lane(point, portal, min, max, halfWidth) {
  const dx = point.x - portal.position.x, dy = point.y - portal.position.y;
  const along = dx * portal.direction.x + dy * portal.direction.y;
  const across = Math.abs(dx * portal.direction.y - dy * portal.direction.x);
  return along >= min && along <= max && across <= halfWidth;
}

export function referenceHeartIsLegalPoint(maze, point, tolerance = 0) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
  const { geometry, exit } = maze;
  const inside = insidePolygon(point, geometry.boundaryPolygon);
  const inExit = lane(point, exit, -0.03, geometry.outsideDistance + 0.005, geometry.exitUsableHalfWidth);
  if (!inside && !inExit) return false;
  for (const wall of visibleSegments(maze)) {
    const required = Math.max(geometry.markerOuterRadius, geometry.inkRadius) + wall.halfWidth + wall.margin;
    if (segmentDistance(point, wall.a, wall.b) + tolerance < required) return false;
  }
  return true;
}

/** Independent swept-capsule check against rounded SVG wall paths. */
export function referenceHeartSweepIsLegal(maze, from, to) {
  const polygon = maze.geometry.boundaryPolygon;
  if (!insidePolygon(from, polygon) || !insidePolygon(to, polygon)) return false;
  for (let index = 0; index < polygon.length; index++) {
    if (segmentsIntersect(from, to, polygon[index], polygon[(index + 1) % polygon.length])) return false;
  }
  for (const wall of visibleSegments(maze)) {
    const required = Math.max(maze.geometry.markerOuterRadius, maze.geometry.inkRadius) + wall.halfWidth + wall.margin;
    if (segmentSegmentDistance(from, to, wall.a, wall.b) < required) return false;
  }
  return true;
}

function visibleSegments(maze) {
  let segments = visibleSegmentCache.get(maze);
  if (segments) return segments;
  const { geometry } = maze, worldRadius = geometry.worldViewRadius, scale = 400 / (2 * worldRadius), result = [];
  const readPaths = (paths, halfWidth) => {
    for (const path of paths) {
      const points = [...path.matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)]
        .map(match => ({ x: Number(match[1]) / scale - worldRadius, y: Number(match[2]) / scale - worldRadius }));
      for (let index = 1; index < points.length; index++) result.push({ a: points[index - 1], b: points[index], halfWidth, margin: geometry.curveApproximationError });
    }
  };
  readPaths(geometry.svgBoundaryPaths, geometry.outerWallHalfWidth);
  readPaths(geometry.svgWallPaths, geometry.internalWallHalfWidth);
  segments = result;
  visibleSegmentCache.set(maze, segments);
  return segments;
}

function segmentsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return abC * abD <= 0 && cdA * cdB <= 0
    && Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) + 1e-12
    && Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <= Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) + 1e-12;
}

function segmentSegmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(segmentDistance(a, c, d), segmentDistance(b, c, d), segmentDistance(c, a, b), segmentDistance(d, a, b));
}

export function referenceMinimumPassageClearance(maze) { return maze.geometry.minimumUsableCenterWidth; }

export function distanceToRenderedWall(point, maze) {
  let nearest = Infinity, wall = null;
  for (const segment of maze.geometry.collisionSegments) {
    const current = segmentDistance(point, segment.a, segment.b);
    if (current < nearest) { nearest = current; wall = segment; }
  }
  return { distance: nearest, wall };
}

export function segmentDistanceForReference(point, a, b) { return segmentDistance(point, a, b); }
export function pointInHeartPolygonForReference(point, polygon) { return insidePolygon(point, polygon); }
export function heartReferenceLength(a, b) { return distance(a, b); }
