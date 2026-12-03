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
  // Independent exhaustive scan of the authored centerline polylines. This
  // also rejects the solid field outside the corridor union, which cannot be
  // inferred from wall distance alone.
  if (!inExit && minimumCenterlineDistance(point, geometry.centerlineEdges) > geometry.halfWidth + geometry.contourApproximationError) return false;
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
  const movementLength = distance(from, to), sampleCount = Math.max(1, Math.ceil(movementLength / 0.002));
  for (let index = 0; index <= sampleCount; index++) {
    const t = index / sampleCount, point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (minimumCenterlineDistance(point, maze.geometry.centerlineEdges) > maze.geometry.halfWidth + maze.geometry.contourApproximationError) return false;
  }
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
  const readPaths = (paths, halfWidth, wallType) => {
    for (const path of paths) {
      let previous = null;
      for (const match of path.matchAll(/([ML])(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
        const point = { x: Number(match[2]) / scale - worldRadius, y: Number(match[3]) / scale - worldRadius };
        if (match[1] === 'M') previous = point;
        else {
          if (previous) result.push({ a: previous, b: point, halfWidth, margin: geometry.curveApproximationError, wallType });
          previous = point;
        }
      }
    }
  };
  readPaths(geometry.svgBoundaryPaths, geometry.outerWallHalfWidth, 'outer-boundary');
  readPaths(geometry.svgWallPaths, geometry.internalWallHalfWidth, 'internal-divider');
  segments = result;
  visibleSegmentCache.set(maze, segments);
  return segments;
}

function minimumCenterlineDistance(point, polylines) {
  let nearest = Infinity;
  for (const points of polylines ?? []) for (let index = 1; index < points.length; index++) {
    nearest = Math.min(nearest, segmentDistance(point, points[index - 1], points[index]));
  }
  return nearest;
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

function raySegmentDistance(origin, direction, a, b) {
  const sx = b.x - a.x, sy = b.y - a.y, qx = a.x - origin.x, qy = a.y - origin.y;
  const denominator = direction.x * sy - direction.y * sx;
  if (Math.abs(denominator) < 1e-12) return Infinity;
  const rayDistance = (qx * sy - qy * sx) / denominator;
  const segmentFraction = (qx * direction.y - qy * direction.x) / denominator;
  return rayDistance >= 0 && segmentFraction >= -1e-8 && segmentFraction <= 1 + 1e-8 ? rayDistance : Infinity;
}

function pointAndTangentAtFraction(points, fraction) {
  const lengths = points.slice(1).map((point, index) => distance(points[index], point));
  const total = lengths.reduce((sum, value) => sum + value, 0), target = total * fraction;
  let travelled = 0;
  for (let index = 0; index < lengths.length; index++) {
    const segmentLength = lengths[index];
    if (travelled + segmentLength >= target || index === lengths.length - 1) {
      if (!segmentLength) return null;
      const amount = Math.max(0, Math.min(1, (target - travelled) / segmentLength));
      return { point: { x: points[index].x + (points[index + 1].x - points[index].x) * amount,
        y: points[index].y + (points[index + 1].y - points[index].y) * amount },
      tangent: { x: (points[index + 1].x - points[index].x) / segmentLength,
        y: (points[index + 1].y - points[index].y) / segmentLength } };
    }
    travelled += segmentLength;
  }
  return null;
}

/** Measures actual rendered wall-to-wall width at one or more edge fractions. */
export function measureRenderedCorridorWidths(maze, fractions = [0.5]) {
  // The silhouette itself closes outer-side passages, so width probes must
  // include both internal dividers and the rendered perimeter. Excluding the
  // rim made an ordinary outer corridor look artificially wide whenever one
  // ray reached the boundary first.
  const renderedWalls = visibleSegments(maze);
  const measurements = [];
  for (const edge of maze.edges) for (const fraction of fractions) {
    const sample = pointAndTangentAtFraction(edge.points, fraction);
    if (!sample) continue;
    const { point, tangent } = sample, normal = { x: -tangent.y, y: tangent.x };
    const negative = { x: -normal.x, y: -normal.y };
    let left = Infinity, right = Infinity, leftWall = null, rightWall = null;
    for (const wall of renderedWalls) {
      const leftHit = raySegmentDistance(point, normal, wall.a, wall.b);
      const rightHit = raySegmentDistance(point, negative, wall.a, wall.b);
      if (leftHit < left) { left = leftHit; leftWall = wall; }
      if (rightHit < right) { right = rightHit; rightWall = wall; }
    }
    const nearestTransition = Math.min(distance(point, maze.nodes[edge.a]), distance(point, maze.nodes[edge.b]));
    const junction = nearestTransition <= (maze.geometry.junctionWidthRadius ?? 0.15);
    if (Number.isFinite(left + right)) {
      const width = left + right, footprint = Math.max(maze.geometry.markerOuterRadius, maze.geometry.inkRadius);
      measurements.push({ edgeId: edge.id, fraction, point: { ...point }, normal, width, left, right,
        visibleWidth: width - (leftWall?.halfWidth ?? 0) - (rightWall?.halfWidth ?? 0),
        usableCenterWidth: width - 2 * footprint - (leftWall?.halfWidth ?? 0) - (rightWall?.halfWidth ?? 0)
          - (leftWall?.margin ?? 0) - (rightWall?.margin ?? 0), junction,
        leftWallType: leftWall?.wallType ?? null, rightWallType: rightWall?.wallType ?? null });
    } else {
      // A perpendicular line through a genuine fork may pass through open
      // branch space without meeting two opposing walls. Preserve that fact
      // in the audit instead of silently dropping the cross-section.
      measurements.push({ edgeId: edge.id, fraction, point: { ...point }, normal,
        width: null, visibleWidth: null, usableCenterWidth: null, junction, missingBoundary: true,
        leftWallType: leftWall?.wallType ?? null, rightWallType: rightWall?.wallType ?? null });
    }
  }
  return measurements;
}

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
