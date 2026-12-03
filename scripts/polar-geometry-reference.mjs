// Independent, deliberately slow geometry reader for Circle collision audits.
// It reconstructs the actual SVG wall strokes instead of using the production
// collision segments or spatial index.
const VIEW_RADIUS = 1.16;
const VIEWBOX_SIZE = 400;
const VIEWBOX_CENTER = VIEWBOX_SIZE / 2;
const WORLD_PER_SVG_UNIT = (2 * VIEW_RADIUS) / VIEWBOX_SIZE;
const TAU = 2 * Math.PI;
const EPSILON = 1e-12;

const point = (x, y) => ({ x, y });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const positiveAngle = angle => ((angle % TAU) + TAU) % TAU;

function svgPoint(x, y) {
  return point((x - VIEWBOX_CENTER) * WORLD_PER_SVG_UNIT, (y - VIEWBOX_CENTER) * WORLD_PER_SVG_UNIT);
}

function parsePath(data, { kind, strokeWidth }) {
  const line = /^M\s*(-?[\d.]+),(-?[\d.]+)L\s*(-?[\d.]+),(-?[\d.]+)$/i.exec(data);
  if (line) return {
    kind: 'line', wallKind: kind, halfWidth: strokeWidth / 2 * WORLD_PER_SVG_UNIT,
    a: svgPoint(Number(line[1]), Number(line[2])), b: svgPoint(Number(line[3]), Number(line[4])),
  };
  const arc = /^M\s*(-?[\d.]+),(-?[\d.]+)A\s*([\d.]+),([\d.]+)\s+0\s+0\s+1\s+(-?[\d.]+),(-?[\d.]+)$/i.exec(data);
  if (arc) {
    const start = svgPoint(Number(arc[1]), Number(arc[2]));
    const end = svgPoint(Number(arc[5]), Number(arc[6]));
    const radius = Number(arc[3]) * WORLD_PER_SVG_UNIT;
    const startAngle = Math.atan2(start.y, start.x), endAngle = Math.atan2(end.y, end.x);
    return { kind: 'arc', wallKind: kind, halfWidth: strokeWidth / 2 * WORLD_PER_SVG_UNIT,
      center: point(0, 0), radius, start, end, startAngle,
      span: positiveAngle(endAngle - startAngle) };
  }
  throw new TypeError(`Unsupported Circle SVG wall path: ${data}`);
}

export function readRenderedCircleWalls(maze) {
  return [
    ...maze.geometry.svgBoundaryPaths.map(data => parsePath(data, { kind: 'outer-boundary', strokeWidth: 2.8 })),
    ...maze.geometry.svgWallPaths.map(data => parsePath(data, { kind: data.includes('A') ? 'arc-wall' : 'radial-wall', strokeWidth: 2.15 })),
  ];
}

function pointSegmentDistance(target, segment) {
  const dx = segment.b.x - segment.a.x, dy = segment.b.y - segment.a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((target.x - segment.a.x) * dx + (target.y - segment.a.y) * dy) / length2)) : 0;
  return Math.hypot(target.x - segment.a.x - dx * t, target.y - segment.a.y - dy * t);
}

function angleIsOnArc(angle, arc) {
  return positiveAngle(angle - arc.startAngle) <= arc.span + 2e-6;
}

function pointArcDistance(target, arc) {
  const angle = Math.atan2(target.y - arc.center.y, target.x - arc.center.x);
  if (angleIsOnArc(angle, arc)) return Math.abs(distance(target, arc.center) - arc.radius);
  return Math.min(distance(target, arc.start), distance(target, arc.end));
}

export function distanceToRenderedWall(pointValue, wall) {
  return wall.kind === 'line' ? pointSegmentDistance(pointValue, wall) : pointArcDistance(pointValue, wall);
}

export function nearestRenderedWall(pointValue, walls) {
  let nearest = null;
  for (const wall of walls) {
    const centerlineDistance = distanceToRenderedWall(pointValue, wall);
    if (!nearest || centerlineDistance - wall.halfWidth < nearest.surfaceDistance) {
      nearest = { wall, centerlineDistance, surfaceDistance: centerlineDistance - wall.halfWidth };
    }
  }
  return nearest;
}

/** Nearest centerline only; do not compare an indexed centerline to a surface-selected wall. */
export function nearestRenderedCenterlineWall(pointValue, walls) {
  let nearest = null;
  for (const wall of walls) {
    const centerlineDistance = distanceToRenderedWall(pointValue, wall);
    if (!nearest || centerlineDistance < nearest.centerlineDistance) nearest = { wall, centerlineDistance };
  }
  return nearest;
}

function orientation(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a, b, c, d) {
  const abC = orientation(a, b, c), abD = orientation(a, b, d);
  const cdA = orientation(c, d, a), cdB = orientation(c, d, b);
  const onSegment = (start, end, candidate) => candidate.x >= Math.min(start.x, end.x) - EPSILON
    && candidate.x <= Math.max(start.x, end.x) + EPSILON
    && candidate.y >= Math.min(start.y, end.y) - EPSILON
    && candidate.y <= Math.max(start.y, end.y) + EPSILON;
  if (Math.abs(abC) <= EPSILON && onSegment(a, b, c)) return true;
  if (Math.abs(abD) <= EPSILON && onSegment(a, b, d)) return true;
  if (Math.abs(cdA) <= EPSILON && onSegment(c, d, a)) return true;
  if (Math.abs(cdB) <= EPSILON && onSegment(c, d, b)) return true;
  return ((abC > 0 && abD < 0) || (abC < 0 && abD > 0))
    && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0));
}

function segmentSegmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegmentDistance(a, { a: c, b: d }), pointSegmentDistance(b, { a: c, b: d }),
    pointSegmentDistance(c, { a, b }), pointSegmentDistance(d, { a, b }));
}

function pointOnArc(pointValue, arc) {
  return angleIsOnArc(Math.atan2(pointValue.y, pointValue.x), arc);
}

function segmentArcDistance(a, b, arc) {
  let closest = Math.min(pointArcDistance(a, arc), pointArcDistance(b, arc),
    pointSegmentDistance(arc.start, { a, b }), pointSegmentDistance(arc.end, { a, b }));
  const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
  if (length2 > EPSILON) {
    const t = Math.max(0, Math.min(1, ((arc.center.x - a.x) * dx + (arc.center.y - a.y) * dy) / length2));
    const projection = point(a.x + dx * t, a.y + dy * t);
    const centerDistance = distance(projection, arc.center);
    const projectionAngle = Math.atan2(projection.y - arc.center.y, projection.x - arc.center.x);
    if (angleIsOnArc(projectionAngle, arc)) closest = Math.min(closest, Math.abs(centerDistance - arc.radius));
    const fx = a.x - arc.center.x, fy = a.y - arc.center.y;
    const qa = length2, qb = 2 * (fx * dx + fy * dy), qc = fx * fx + fy * fy - arc.radius * arc.radius;
    const discriminant = qb * qb - 4 * qa * qc;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      for (const crossingT of [(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)]) {
        if (crossingT >= 0 && crossingT <= 1) {
          const crossing = point(a.x + crossingT * dx, a.y + crossingT * dy);
          if (pointOnArc(crossing, arc)) return 0;
        }
      }
    }
  }
  return closest;
}

/** Exact minimum centerline separation from a movement segment to the parsed SVG wall paths. */
export function movementDistanceToRenderedWall(a, b, wall) {
  return wall.kind === 'line' ? segmentSegmentDistance(a, b, wall.a, wall.b) : segmentArcDistance(a, b, wall);
}

export function referenceMovementCollision(a, b, walls, markerRadius) {
  let nearest = null;
  for (const wall of walls) {
    const centerlineDistance = movementDistanceToRenderedWall(a, b, wall);
    const required = markerRadius + wall.halfWidth;
    if (!nearest || centerlineDistance - required < nearest.margin) {
      nearest = { wall, centerlineDistance, required, margin: centerlineDistance - required };
    }
  }
  return { blocked: nearest.margin < -1e-10, margin: nearest.margin, nearest };
}

export const POLAR_RENDER_REFERENCE = Object.freeze({
  viewRadius: VIEW_RADIUS, viewBoxSize: VIEWBOX_SIZE, worldPerSvgUnit: WORLD_PER_SVG_UNIT,
  markerFillRadiusSvg: 4.1, markerStrokeWidthSvg: 3, inkStrokeWidthsSvg: Object.freeze([4.2, 4.5]),
  internalWallStrokeWidthSvg: 2.15, outerWallStrokeWidthSvg: 2.8,
  get markerRadiusWorld() { return (4.1 + 3 / 2) * WORLD_PER_SVG_UNIT; },
  get inkRadiusWorld() { return Math.max(4.2, 4.5) / 2 * WORLD_PER_SVG_UNIT; },
});
