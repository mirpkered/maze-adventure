import { mkdir, writeFile } from 'node:fs/promises';
import { createHeartMaze as createPhase6, heartBoundaryPoint as boundaryPhase6, heartPointToSvg as pointPhase6 } from '../../src/heart-maze-phase6.js';
import { createHeartMaze as createPhase6B, heartBoundaryPoint as boundaryPhase6B, heartPointToSvg as pointPhase6B } from '../../src/heart-maze-uniform.js';
import { createHeartMaze as createPhase6C, heartPointToSvg as pointPhase6C } from '../../src/heart-maze-structured.js';
import { createPolarCircleMaze, polarPointToSvg, polarWallGeometry, getPolarCircleSolutionPolyline } from '../../src/polar-maze.js';

const OUT = new URL('../../docs/assets/heart-phase6d/', import.meta.url);
const SVG_PX_PER_WORLD = 400 / 2.32;
const CORRIDOR_WORLD = 0.15;
const CORRIDOR_PX = CORRIDOR_WORLD * SVG_PX_PER_WORLD;
const WORLD_PER_PX = 2.32 / 400;
const BG = '#fffdf7';
const WALL = '#4b4034';
const ROUTE = '#a75e35';
const START = '#4e8064';
const EXIT = '#bd5963';
const shapeCache = new Map();
const widthAudits = [];

const cubic = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return {
    x: u ** 3 * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t ** 3 * p3.x,
    y: u ** 3 * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t ** 3 * p3.y,
  };
};
const point = (x, y) => ({ x, y });
const candidate = (id, title, description, segments) => ({ id, title, description, segments });

// These cubic profiles were deliberately drawn independently of the older
// homothetic contours. They use the same 400-unit game reference box.
const silhouettes = [
  candidate('phase6', 'Phase 6 · original', '2.19 × 1.72 u · notch 0.41 u', []),
  candidate('phase6b', 'Phase 6B · rejected', '1.892 × 1.578 u · notch 0.16 u', []),
  candidate('balanced', 'Candidate 1 · balanced', 'round lobes · moderate notch · restrained tip', [
    [point(200, 104), point(209, 70), point(244, 52), point(279, 62)],
    [point(279, 62), point(326, 69), point(360, 108), point(353, 164)],
    [point(353, 164), point(347, 238), point(266, 318), point(200, 365)],
    [point(200, 365), point(134, 318), point(53, 238), point(47, 164)],
    [point(47, 164), point(40, 108), point(74, 69), point(121, 62)],
    [point(121, 62), point(156, 52), point(191, 70), point(200, 104)],
  ]),
  candidate('round', 'Candidate 2 · rounder lobes', 'fuller upper curves · deeper but soft notch', [
    [point(200, 112), point(207, 72), point(242, 47), point(282, 56)],
    [point(282, 56), point(335, 65), point(368, 104), point(361, 159)],
    [point(361, 159), point(352, 242), point(270, 321), point(200, 362)],
    [point(200, 362), point(130, 321), point(48, 242), point(39, 159)],
    [point(39, 159), point(32, 104), point(65, 65), point(118, 56)],
    [point(118, 56), point(158, 47), point(193, 72), point(200, 112)],
  ]),
  candidate('fuller', 'Candidate 3 · fuller lower body', 'compact lobes · full middle · shorter point', [
    [point(200, 105), point(208, 77), point(240, 62), point(273, 67)],
    [point(273, 67), point(322, 74), point(358, 111), point(352, 165)],
    [point(352, 165), point(344, 229), point(262, 294), point(200, 347)],
    [point(200, 347), point(138, 294), point(56, 229), point(48, 165)],
    [point(48, 165), point(42, 111), point(78, 74), point(127, 67)],
    [point(127, 67), point(160, 62), point(192, 77), point(200, 105)],
  ]),
];

function sampleSegments(segments, perSegment = 60) {
  const result = [];
  for (let s = 0; s < segments.length; s++) {
    const bez = segments[s];
    for (let i = 0; i < perSegment; i++) result.push(cubic(...bez, i / perSegment));
  }
  return result;
}
function pathFromPoints(points, close = false) {
  return `${points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('')}${close ? 'Z' : ''}`;
}
function heartPath(profile) {
  if (!profile.segments.length) return null;
  return `M${profile.segments[0][0].x},${profile.segments[0][0].y}` + profile.segments.map(s => `C${s[1].x},${s[1].y} ${s[2].x},${s[2].y} ${s[3].x},${s[3].y}`).join('') + 'Z';
}
function pointSegmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
  const t = d2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
function nearestPolylinePoint(p, polyline) {
  let best = null, distance = Infinity;
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1], b = polyline[i], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    const t = d2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2)) : 0;
    const q = point(a.x + dx * t, a.y + dy * t), d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < distance) { distance = d; best = q; }
  }
  return { point: best, distance };
}
function pointInPolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function minBoundaryDistance(p, poly) {
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) min = Math.min(min, pointSegmentDistance(p, poly[i], poly[(i + 1) % poly.length]));
  return min;
}
function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.round((sorted.length - 1) * fraction)] : null;
}
function nearestPolygonPoint(p, poly) {
  let best = null, bestD = Infinity;
  for (const q of poly) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) { best = q; bestD = d; }
  }
  return { ...best };
}
function offsetPolyline(poly, insetPx, center = point(200, 210), rayCount = 360) {
  const result = [];
  for (let i = 0; i < rayCount; i++) {
    const angle = Math.PI * 2 * i / rayCount, dx = Math.cos(angle), dy = Math.sin(angle);
    let lo = 0, hi = 240;
    for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) / 2, p = point(center.x + dx * mid, center.y + dy * mid);
      if (pointInPolygon(p, poly)) lo = mid; else hi = mid;
    }
    const boundaryRadius = lo;
    let left = 0, right = boundaryRadius;
    for (let k = 0; k < 16; k++) {
      const mid = (left + right) / 2, p = point(center.x + dx * mid, center.y + dy * mid);
      if (minBoundaryDistance(p, poly) > insetPx) left = mid; else right = mid;
    }
    result.push(point(center.x + dx * (left + right) / 2, center.y + dy * (left + right) / 2));
  }
  return result;
}
function polylineLengths(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  return lengths;
}
function pointAtLength(points, lengths, target) {
  const total = lengths.at(-1), wanted = Math.max(0, Math.min(total, target * total));
  let index = lengths.findIndex(v => v >= wanted);
  if (index < 1) return { ...points[0] };
  const t = (wanted - lengths[index - 1]) / (lengths[index] - lengths[index - 1] || 1);
  return point(points[index - 1].x + (points[index].x - points[index - 1].x) * t, points[index - 1].y + (points[index].y - points[index - 1].y) * t);
}
function cutPolyline(points, gaps = [], gapPx = 18) {
  const lengths = polylineLengths(points), total = lengths.at(-1), intervals = gaps.map(g => [Math.max(0, g * total - gapPx / 2), Math.min(total, g * total + gapPx / 2)]).sort((a, b) => a[0] - b[0]);
  const pieces = [];
  let start = 0;
  for (const [a, b] of intervals) { if (a > start) pieces.push([start / total, a / total]); start = Math.max(start, b); }
  if (start < total) pieces.push([start / total, 1]);
  return pieces.map(([a, b]) => {
    const pts = [pointAtLength(points, lengths, a)];
    for (let i = 1; i < points.length - 1; i++) if (lengths[i] > a * total && lengths[i] < b * total) pts.push(points[i]);
    pts.push(pointAtLength(points, lengths, b));
    return pathFromPoints(pts);
  }).join('');
}
function svgPath(d, cls = 'wall', extra = '') { return `<path class="${cls}" d="${d}" ${extra}/>`; }
function lineString(a, b, bow = 0, samples = 24) {
  const dx = b.x - a.x;
  const p1 = point(a.x + dx * .34, a.y + bow), p2 = point(b.x - dx * .34, b.y + bow);
  return Array.from({ length: samples + 1 }, (_, i) => cubic(a, p1, p2, b, i / samples));
}
function rng(seed) {
  let x = (seed + 1) >>> 0 || 0x9e3779b9;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}
const choose = (array, random) => array[Math.floor(random() * array.length)];

function sampleOpenings(points, seed, family, count = 2, gapPx = 18) {
  const patterns = count >= 3 ? [[.19, .43, .68], [.31, .56, .81], [.19, .56, .81]]
    : count === 2 ? [[.22, .68], [.31, .81], [.19, .56]] : [[.31], [.68], [.43]];
  const positions = patterns[Math.abs(seed * 17 + family) % patterns.length];
  return cutPolyline(points, positions, gapPx);
}

function makeCoreLane(inner, targetY, bow = 0) {
  const left = nearestPolygonPoint(point(76, targetY), inner);
  const right = nearestPolygonPoint(point(324, targetY), inner);
  return lineString(left, right, bow, 72);
}
function sampleBezierPath(control, count = 160) {
  return Array.from({ length: count + 1 }, (_, i) => cubic(...control, i / count));
}
function transverseWall(a, b, curve = 0, samples = 20) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const p1 = point(a.x + dx * .35 + curve, a.y + dy * .35);
  const p2 = point(a.x + dx * .65 + curve, a.y + dy * .65);
  return Array.from({ length: samples + 1 }, (_, i) => cubic(a, p1, p2, b, i / samples));
}
function boundaryGap(points, target, halfSpan = 8) {
  let index = 0, best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = Math.hypot(points[i].x - target.x, points[i].y - target.y);
    if (d < best) { best = d; index = i; }
  }
  const a = points[(index - halfSpan + points.length) % points.length], b = points[(index + halfSpan) % points.length];
  return `<path class="erase" d="M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}"/>`;
}
function radialSharedWalls(outer, inner, count, center, seed, family, openingFraction = 0.5) {
  const paths = [];
  for (let spoke = 0; spoke < count; spoke++) {
    const angle = Math.PI * 2 * spoke / count;
    const a = pointAtAngleOnPolygon(outer, angle, center);
    const b = pointAtAngleOnPolygon(inner, angle, center);
    const open = (seed * 13 + family * 7 + spoke * 5) % 6 === 2;
    paths.push(svgPath(open ? cutPolyline([a, b], [openingFraction], 12) : pathFromPoints([a, b])));
  }
  return paths;
}
function radialWidthSamples(outer, inner, count, center) {
  const rays = Array.from({ length: count }, (_, spoke) => {
    const angle = Math.PI * 2 * spoke / count;
    return { a: pointAtAngleOnPolygon(outer, angle, center), b: pointAtAngleOnPolygon(inner, angle, center) };
  });
  const lerp = (a, b, t) => point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  return [0.25, 0.5, 0.75].flatMap(fraction => rays.map((ray, i) => {
    const next = rays[(i + 1) % rays.length];
    const a = lerp(ray.a, ray.b, fraction), b = lerp(next.a, next.b, fraction);
    return { a, b, widthPx: Math.hypot(b.x - a.x, b.y - a.y), fraction, sector: i };
  }));
}

function coreA(inner, seed) {
  const ys = [158, 184, 210, 236, 262, 288];
  const bows = [-2, -1, 0, 1, 2, 3];
  const lanes = ys.map((y, i) => makeCoreLane(inner, y, bows[i]));
  const paths = lanes.map((lane, i) => svgPath(sampleOpenings(lane, seed, 100 + i, seed % 2 ? 2 : 1, 17)));
  paths.push(arcBetween(inner, [108, 128], [181, 151], [118, 86], [160, 91], seed, 119, 1));
  paths.push(arcBetween(inner, [292, 130], [219, 151], [282, 88], [240, 93], seed + 1, 120, 1));
  const divs = [.20, .42, .64, .83];
  let wallId = 0;
  for (let row = 0; row < lanes.length - 1; row++) {
    for (let col = 0; col < divs.length; col++) {
      const t = Math.max(.13, Math.min(.87, divs[col] + (row % 2 ? .035 : -.02) + (seed % 3 - 1) * .012));
      const p = pointAtLength(lanes[row], polylineLengths(lanes[row]), t);
      const q = pointAtLength(lanes[row + 1], polylineLengths(lanes[row + 1]), t);
      if ((seed + row * 3 + col * 5) % 4 !== 1) paths.push(svgPath(cutPolyline(transverseWall(p, q, (col % 2 ? -1 : 1) * 3), [0.5], 11)));
      wallId++;
    }
  }
  const measureSamples = lanes.slice(0, -1).map((lane, i) => {
    const p = pointAtLength(lane, polylineLengths(lane), .5), q = nearestPolylinePoint(p, lanes[i + 1]).point;
    return { a: p, b: q, widthPx: Math.hypot(q.x - p.x, q.y - p.y) };
  });
  return { paths, measureSamples, name: 'Sweeping curved lanes', note: 'six gently bowed shared walls · staggered transverse dividers' };
}

function arcBetween(inner, startTarget, endTarget, control1, control2, seed, family, gaps = 1) {
  const a = nearestPolygonPoint(point(...startTarget), inner), b = nearestPolygonPoint(point(...endTarget), inner);
  const c1 = point(...control1), c2 = point(...control2);
  const pts = sampleBezierPath([a, c1, c2, b], 120);
  return svgPath(sampleOpenings(pts, seed, family, gaps, 16));
}
function coreB(inner, seed) {
  const paths = [];
  // Paired partial arcs inhabit the lobes; the core below them is a separate
  // sequence of broad cross-body arches rather than another heart outline.
  paths.push(arcBetween(inner, [115, 103], [185, 147], [127, 77], [160, 86], seed, 201, 1));
  paths.push(arcBetween(inner, [94, 126], [163, 157], [113, 97], [143, 110], seed + 1, 202, 1));
  paths.push(arcBetween(inner, [285, 105], [215, 148], [273, 79], [240, 87], seed + 2, 203, 1));
  paths.push(arcBetween(inner, [306, 128], [237, 158], [289, 98], [257, 111], seed + 3, 204, 1));
  const yRows = [169, 199, 229, 259, 289];
  const lanes = yRows.map((y, i) => makeCoreLane(inner, y, i % 2 ? 3 : -3));
  lanes.forEach((lane, i) => paths.push(svgPath(sampleOpenings(lane, seed, 210 + i, 1 + (seed + i) % 2, 18))));
  for (let row = 0; row < lanes.length - 1; row++) {
    const t = [.28, .48, .70][(row + seed) % 3];
    const p = pointAtLength(lanes[row], polylineLengths(lanes[row]), t);
    const q = pointAtLength(lanes[row + 1], polylineLengths(lanes[row + 1]), t + (row % 2 ? -.025 : .025));
    if ((row + seed) % 3 !== 1) paths.push(svgPath(cutPolyline(transverseWall(p, q, row % 2 ? 5 : -5), [.5], 11)));
  }
  // A shared central spine ties the lobe arcs into the lower core.
  const spine = sampleBezierPath([point(200, 146), point(186, 180), point(216, 222), point(200, 305)], 160);
  paths.push(svgPath(sampleOpenings(spine, seed, 225, 3, 17)));
  const measureSamples = lanes.slice(0, -1).map((lane, i) => {
    const p = pointAtLength(lane, polylineLengths(lane), .5), q = nearestPolylinePoint(p, lanes[i + 1]).point;
    return { a: p, b: q, widthPx: Math.hypot(q.x - p.x, q.y - p.y) };
  });
  return { paths, measureSamples, name: 'Twin-lobe arcs + middle spine', note: 'independent lobe arcs · cross-body core · shared central connector' };
}

function coreC(inner, seed) {
  const paths = [];
  // A constant-normal-offset oval builds the independent core. It deliberately
  // does not repeat the Heart silhouette; lobe returns join it above.
  // Compact core leaves full-width transition regions around it. The former
  // broad oval crossed the available heart interior near the lower body.
  const center = point(200, 225), base = { rx: 72, ry: 68 }, levels = [0, 26, 52];
  const ellipses = levels.map(inset => Array.from({ length: 720 }, (_, i) => {
    const t = Math.PI * 2 * i / 720, c = Math.cos(t), s = Math.sin(t);
    const nx = c / base.rx, ny = s / base.ry, n = Math.hypot(nx, ny);
    return point(center.x + base.rx * c - inset * nx / n, center.y + base.ry * s - inset * ny / n);
  }));
  ellipses.forEach((ellipse, i) => paths.push(svgPath(sampleOpenings(ellipse, seed, 301 + i, 2, 16))));
  for (let ring = 0; ring < ellipses.length - 1; ring++) {
    for (let spoke = 0; spoke < 16; spoke++) {
      if ((seed + ring * 5 + spoke * 3) % 4 === 0) continue;
      const index = Math.round(spoke / 16 * ellipses[ring].length) % ellipses[ring].length;
      const edge = [ellipses[ring][index], ellipses[ring + 1][index]];
      paths.push(svgPath(cutPolyline(edge, [.5], 11)));
    }
  }
  // Angular correspondence keeps transition dividers ordered through both
  // lobes. Nearest-point matching made them converge at the oval crown.
  paths.push(...radialSharedWalls(inner, ellipses[0], 24, center, seed, 319, 0.58));
  const measureSamples = ellipses.slice(0, -1).map((ellipse, i) => {
    const index = 180;
    const a = ellipse[index], b = ellipses[i + 1][index];
    return { a, b, widthPx: Math.hypot(b.x - a.x, b.y - a.y) };
  });
  return { paths, measureSamples, transitionSamples: radialWidthSamples(inner, ellipses[0], 24, center), name: 'Elliptic core + fan transitions', note: 'one Heart-following band · oval shared-wall core · ordered fan connectors' };
}
function coreD(inner, seed) {
  // Same footprint and nominal lane depth as C, with rounded-square walls.
  const paths = [], center = point(200, 225), base = { rx: 72, ry: 68 }, exponent = 2.7;
  const superellipsePoint = t => point(center.x + base.rx * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** (2 / exponent),
    center.y + base.ry * Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** (2 / exponent));
  const raw = Array.from({ length: 960 }, (_, i) => superellipsePoint(Math.PI * 2 * i / 960));
  const contours = [0, 26, 52].map(offset => raw.map((p, i) => {
    const before = raw[(i - 1 + raw.length) % raw.length], after = raw[(i + 1) % raw.length];
    const tx = after.x - before.x, ty = after.y - before.y, len = Math.hypot(tx, ty) || 1;
    let nx = -ty / len, ny = tx / len;
    if (nx * (center.x - p.x) + ny * (center.y - p.y) < 0) { nx = -nx; ny = -ny; }
    return point(p.x + nx * offset, p.y + ny * offset);
  }));
  contours.forEach((contour, i) => paths.push(svgPath(sampleOpenings(contour, seed, 401 + i, 2, 14))));
  for (let band = 0; band < contours.length - 1; band++) {
    paths.push(...radialSharedWalls(contours[band], contours[band + 1], 16, center, seed, 401 + band));
  }
  paths.push(...radialSharedWalls(inner, contours[0], 24, center, seed, 419, 0.58));
  const measureSamples = contours.slice(0, -1).map((contour, i) => {
    const at = Math.floor(contour.length * .125), a = contour[at], b = contours[i + 1][at];
    return { a, b, widthPx: Math.hypot(a.x - b.x, a.y - b.y) };
  });
  return { paths, measureSamples, transitionSamples: radialWidthSamples(inner, contours[0], 24, center), name: 'Rounded-square core + fan transitions', note: 'one Heart-following band · soft superellipse core · ordered fan connectors' };
}

const SELECTED_SILHOUETTE = silhouettes[4];
const ARCHS = [
  { id: 'a', title: 'A · Sweeping curved lanes', description: 'one inset perimeter band + staggered cross-body shared walls', builder: coreA },
  { id: 'b', title: 'B · Twin-lobe arcs + middle spine', description: 'lobe-local arcs connect to a separate broad core', builder: coreB },
  { id: 'c', title: 'C · Elliptic core + fan transitions', description: 'one Heart-following band · oval shared-wall core · ordered fan connectors', builder: coreC },
  { id: 'd', title: 'D · Rounded-square core + fan transitions', description: 'one Heart-following band · soft superellipse core · ordered fan connectors', builder: coreD },
];
const SHORTLIST = ARCHS.filter(arch => arch.id === 'c' || arch.id === 'd');

function pointAtAngleOnPolygon(poly, angle, center = point(200, 210)) {
  let best = null, bestAngle = Infinity;
  for (const p of poly) {
    const a = Math.atan2(p.y - center.y, p.x - center.x);
    const d = Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle)));
    if (d < bestAngle) { best = p; bestAngle = d; }
  }
  return { ...best };
}
function makeMaze(profile, architecture, seed, solved = false, annotated = false) {
  let shape = shapeCache.get(profile.id);
  if (!shape) {
    const outer = sampleSegments(profile.segments, 60);
    shape = { outer, inner: offsetPolyline(outer, CORRIDOR_PX) };
    shapeCache.set(profile.id, shape);
  }
  const { outer, inner } = shape;
  const core = architecture.builder(inner, seed);
  const parts = [];
  // One ordinary-width perimeter band. Spoke locations are shared dividers;
  // omission creates a passage between neighboring perimeter regions.
  const spokes = 24;
  const openSpokes = new Set([seed % spokes, (seed * 5 + 4) % spokes, (seed * 7 + 9) % spokes, (seed * 11 + 2) % spokes]);
  for (let i = 0; i < spokes; i++) {
    if (openSpokes.has(i)) continue;
    const a = pointAtAngleOnPolygon(outer, 2 * Math.PI * i / spokes);
    const b = pointAtAngleOnPolygon(inner, 2 * Math.PI * i / spokes);
    parts.push(svgPath(pathFromPoints([a, b])));
  }
  parts.push(...core.paths);
  const innerD = pathFromPoints(inner, true), outerD = pathFromPoints(outer, true);
  let base = `<g class="walls">${svgPath(innerD, 'inner')}${parts.join('')}</g>`;
  // Deterministic access portals connect the outer band to the independent core.
  const portalAngles = [-2.43, -1.92, -1.20, -.64, .23, .91, 1.75, 2.50];
  const portalPoints = portalAngles.map(a => pointAtAngleOnPolygon(inner, a));
  // Screen-space white gaps create actual visible outer openings in the sketch.
  const start = pointAtAngleOnPolygon(outer, -2.56), finish = pointAtAngleOnPolygon(outer, .68);
  const startInner = pointAtAngleOnPolygon(inner, -2.56), finishInner = pointAtAngleOnPolygon(inner, .68);
  const exits = `${boundaryGap(outer, start, 7)}${boundaryGap(outer, finish, 7)}`;
  const internal = portalPoints.map(p => boundaryGap(inner, p, 5)).join('');
  base += `<g class="openings">${exits}${internal}</g>`;
  base += svgPath(outerD, 'rim');
  base += `<circle class="start" cx="${start.x.toFixed(1)}" cy="${start.y.toFixed(1)}" r="4"/><text class="small start-label" x="${(start.x - 5).toFixed(1)}" y="${(start.y - 12).toFixed(1)}">START</text>`;
  base += `<circle class="exit" cx="${finish.x.toFixed(1)}" cy="${finish.y.toFixed(1)}" r="4"/><text class="small exit-label" x="${(finish.x + 5).toFixed(1)}" y="${(finish.y + 12).toFixed(1)}">EXIT</text>`;
  if (solved) {
    const route = [startInner, point(104, 166), point(154, 176), point(184, 208), point(230, 230), point(264, 278), finishInner];
    base += svgPath(pathFromPoints(route), 'route');
  }
  if (annotated) {
    const rimTargets = [point(116, 65), point(48, 165), point(124, 291)];
    const rimSamples = rimTargets.map(target => {
      const a = nearestPolygonPoint(target, outer), b = nearestPolygonPoint(a, inner);
      return { a, b, widthPx: Math.hypot(a.x - b.x, a.y - b.y), label: 'rim' };
    });
    const transition = (core.transitionSamples ?? []).filter(sample => sample.fraction === 0.5).sort((a, b) => a.widthPx - b.widthPx);
    const transitionMarks = transition.length ? [transition[0], transition[Math.floor(transition.length / 2)], transition.at(-1)] : [];
    const samples = [...rimSamples, ...(core.measureSamples ?? []).slice(0, 2), ...transitionMarks];
    base += `<g class="measure">${samples.map(({ a, b, widthPx }, i) => `<path d="M${a.x},${a.y}L${b.x},${b.y}"/><text x="${(a.x + b.x) / 2 + 5}" y="${(a.y + b.y) / 2 + (i % 2 ? 11 : -4)}">${widthPx.toFixed(1)} px / ${(widthPx * WORLD_PER_PX).toFixed(3)} u</text>`).join('')}</g>`;
  }
  const area = (points => Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2))(outer);
  return { markup: base, outer, inner, core, area, start, finish };
}

function card({ title, subtitle = '', body, x, y, w, h, label = '' }) {
  return `<g transform="translate(${x},${y})"><rect class="card" width="${w}" height="${h}" rx="12"/><text class="title" x="16" y="24">${title}</text>${subtitle ? `<text class="sub" x="16" y="43">${subtitle}</text>` : ''}<g transform="translate(${w / 2 - 200},${h / 2 - 200 + 3})">${body}</g>${label ? `<text class="meta" x="16" y="${h - 12}">${label}</text>` : ''}</g>`;
}
function svgWrap(width, height, body, title = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>${title}</title><style>
  .bg{fill:#e9e0d0}.card{fill:#fffdf7;stroke:#ddd3c2;stroke-width:1}.title{font:600 15px system-ui;fill:#44392d}.sub,.meta{font:11px system-ui;fill:#665d51}.wall,.inner,.sil{fill:none;stroke:${WALL};stroke-width:2.15;stroke-linecap:round;stroke-linejoin:round}.sil{stroke-width:3}.rim{fill:none;stroke:#44382c;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}.erase{fill:none;stroke:#fffdf7;stroke-width:9;stroke-linecap:butt}.start{fill:${START};stroke:white;stroke-width:1.5}.exit{fill:${EXIT};stroke:white;stroke-width:1.5}.start-label,.exit-label{font-weight:700;fill:#62584b}.small{font:8px system-ui}.route{fill:none;stroke:${ROUTE};stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round;opacity:.78}.measure path{stroke:#287e9f;stroke-width:1.4;marker-start:url(#arrow);marker-end:url(#arrow)}.measure text{font:9px system-ui;fill:#146080}.measure{pointer-events:none}
  </style><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto"><path d="M0,0L7,3.5L0,7" fill="none" stroke="#287e9f" stroke-width="1"/></marker></defs><rect class="bg" width="100%" height="100%"/>${body}</svg>`;
}
function renderSilhouettes() {
  const W = 1300, H = 570, panelW = 250, panelH = 535, pad = 12;
  const profiles = [silhouettes[0], silhouettes[1], ...silhouettes.slice(2)];
  const entries = profiles.map((p, index) => {
    let path;
    if (p.id === 'phase6') path = pathFromPoints(Array.from({ length: 512 }, (_, i) => pointPhase6(boundaryPhase6(Math.PI * 2 * i / 512), 400)), true);
    else if (p.id === 'phase6b') path = pathFromPoints(Array.from({ length: 512 }, (_, i) => pointPhase6B(boundaryPhase6B(Math.PI * 2 * i / 512), 400)), true);
    else path = heartPath(p);
    const scale = .62, x = (panelW - 10 - 400 * scale) / 2;
    return `<g transform="translate(${pad + index * panelW},${pad})"><rect class="card" width="${panelW - 10}" height="${panelH}" rx="12"/><text class="title" x="14" y="26">${p.title}</text><text class="sub" x="14" y="45">${p.description}</text><g transform="translate(${x},75) scale(${scale})"><path class="sil" d="${path}"/></g><text class="meta" x="14" y="${panelH - 20}">${p.id === 'phase6' ? 'wide lobes · deep notch · narrow tail' : p.id === 'phase6b' ? 'flatter lobes · shallow notch · long point' : `${Math.round((Math.max(...sampleSegments(p.segments).map(q => q.x)) - Math.min(...sampleSegments(p.segments).map(q => q.x))))} × ${Math.round((Math.max(...sampleSegments(p.segments).map(q => q.y)) - Math.min(...sampleSegments(p.segments).map(q => q.y))))} SVG px · new cubic outline`}</text></g>`;
  }).join('');
  return svgWrap(W, H, entries, 'Heart silhouette candidates');
}

function renderComparison() {
  const W = 1680, H = 790, cols = 4, w = 410, h = 375, pad = 10;
  const items = [];
  const circle = createPolarCircleMaze({ seed: 0 }), geometry = polarWallGeometry(circle);
  const circleMarkup = [...geometry.boundaries.map(d => svgPath(d, 'rim')), ...geometry.walls.map(d => svgPath(d))].join('');
  const phase6 = createPhase6({ seed: 0 }), phase6b = createPhase6B({ seed: 0 });
  const phase6c = createPhase6C({ seed: 0 });
  const references = [
    ['Accepted Circle', 'polar shared walls · seed 0', circleMarkup],
    ['Phase 6 · original', 'scaled Heart contour maze · seed 0', [...phase6.geometry.svgBoundaryPaths.map(d => svgPath(d, 'rim')), ...phase6.geometry.svgWallPaths.map(d => svgPath(d))].join('')],
    ['Phase 6B · rejected', 'fixed-width tube scaffold · seed 0', [...phase6b.geometry.svgBoundaryPaths.map(d => svgPath(d, 'rim')), ...phase6b.geometry.svgWallPaths.map(d => svgPath(d))].join('')],
    ['Phase 6C · research', 'curved wall fragments · seed 0', [...phase6c.geometry.svgBoundaryPaths.map(d => svgPath(d, 'rim')), ...phase6c.geometry.svgWallPaths.map(d => svgPath(d))].join('')],
  ];
  references.forEach(([t, s, b], i) => items.push(card({ title: t, subtitle: s, body: b, x: pad + i % cols * w, y: pad + Math.floor(i / cols) * h, w: w - 8, h: h - 8 })));
  for (let i = 0; i < ARCHS.length; i++) {
    const arch = ARCHS[i], maze = makeMaze(SELECTED_SILHOUETTE, arch, 4, false);
    items.push(card({ title: arch.title, subtitle: `seed 4 · ${arch.description}`, body: maze.markup, x: pad + i % cols * w, y: pad + 1 * h, w: w - 8, h: h - 8 }));
  }
  return svgWrap(W, H, items.join(''), 'Accepted Circle and Heart visual architecture comparison');
}

function renderContactSheet() {
  const cols = 3, w = 420, h = 440, pad = 12, rows = ARCHS.length, W = cols * w + pad, H = rows * h + pad;
  const panels = [];
  ARCHS.forEach((arch, ai) => {
    for (let seed = 0; seed < 3; seed++) {
      console.log(`building contact ${arch.id}/${seed}`);
      const maze = makeMaze(SELECTED_SILHOUETTE, arch, seed, false);
      panels.push(card({ title: `${arch.title} · seed ${seed}`, subtitle: arch.description, body: maze.markup,
        x: pad + seed * w, y: pad + ai * h, w: w - 10, h: h - 10,
        label: 'deterministic wall concept · region graph not yet validated' }));
    }
  });
  return svgWrap(W, H, panels.join(''), 'Three architectures with three deterministic layouts each');
}

function renderShortlistPage() {
  const w = 630, h = 700, pad = 16, items = [];
  SHORTLIST.forEach((arch, i) => {
    const maze = makeMaze(SELECTED_SILHOUETTE, arch, 7, false);
    items.push(card({ title: arch.title, subtitle: arch.description, body: maze.markup, x: pad + i * (w + 12), y: pad, w, h,
      label: `seed 7 · one perimeter band (${CORRIDOR_WORLD.toFixed(3)} u target) · concept only` }));
  });
  return svgWrap(SHORTLIST.length * w + (SHORTLIST.length + 1) * pad, h + 2 * pad, items.join(''), 'Heart architecture shortlist');
}

function renderIndividual(arch, seed, solved = false, annotated = false) {
  const W = 960, H = 1040, maze = makeMaze(SELECTED_SILHOUETTE, arch, seed, solved, annotated);
  const body = `<text class="title" x="40" y="42">${arch.title} · seed ${seed}${solved ? ' · route illustration' : ''}</text><text class="sub" x="40" y="64">${arch.description} · prototype artwork, not a playable build</text><g transform="translate(95,125) scale(1.72)">${maze.markup}</g><text class="meta" x="40" y="1005">Target ordinary spacing: 0.150 world u / ${CORRIDOR_PX.toFixed(2)} SVG px · ${solved ? 'illustrative path only; not collision-validated' : 'unsolved layout'}</text>`;
  return svgWrap(W, H, body, `${arch.title} Heart maze concept`);
}

function renderWidthSheet() {
  const W = 1680, H = 820, cols = 4, w = 410, h = 780, pad = 10;
  widthAudits.length = 0;
  const body = ARCHS.map((arch, i) => {
    const maze = makeMaze(SELECTED_SILHOUETTE, arch, 2, false, true);
    const widths = [];
    for (let j = 0; j < maze.outer.length; j += 23) {
      const p = maze.outer[j], q = maze.outer[(j + 1) % maze.outer.length];
      const mid = point((p.x + q.x) / 2, (p.y + q.y) / 2);
      const d = minBoundaryDistance(mid, maze.inner) * WORLD_PER_PX;
      if (Number.isFinite(d)) widths.push(d);
    }
    const coreWidths = (maze.core.measureSamples ?? []).map(sample => sample.widthPx * WORLD_PER_PX);
    const transitionWidths = (maze.core.transitionSamples ?? []).map(sample => sample.widthPx * WORLD_PER_PX);
    widthAudits.push({
      architecture: arch.id,
      perimeterWorld: { min: Math.min(...widths), median: percentile(widths, 0.5), p90: percentile(widths, 0.9), max: Math.max(...widths) },
      coreSampleWorld: { min: coreWidths.length ? Math.min(...coreWidths) : null, max: coreWidths.length ? Math.max(...coreWidths) : null },
      fanSpacingWorld: transitionWidths.length ? { samples: transitionWidths.length, min: Math.min(...transitionWidths), p10: percentile(transitionWidths, 0.1), median: percentile(transitionWidths, 0.5), p90: percentile(transitionWidths, 0.9), max: Math.max(...transitionWidths), interpretation: 'Euclidean spacing between adjacent divider samples at matched fractions; prototype diagnostic, not a normal-clearance or collision proof' } : null,
    });
    const stats = `rim ${Math.min(...widths).toFixed(3)}–${Math.max(...widths).toFixed(3)} u · core ${coreWidths.length ? Math.min(...coreWidths).toFixed(3) : 'n/a'}–${coreWidths.length ? Math.max(...coreWidths).toFixed(3) : 'n/a'} u · fan ${transitionWidths.length ? Math.min(...transitionWidths).toFixed(3) : 'n/a'}–${transitionWidths.length ? Math.max(...transitionWidths).toFixed(3) : 'n/a'} u`;
    return card({ title: arch.title, subtitle: 'blue marks show nominal cross-sections', body: maze.markup,
      x: pad + i * w, y: pad, w: w - 8, h: h - 8, label: stats });
  }).join('');
  return svgWrap(W, H, body, 'Heart corridor-width diagnostics');
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const renderers = [
    ['heart-phase6d-silhouettes.svg', renderSilhouettes],
    ['heart-phase6d-architecture-comparison.svg', renderComparison],
    ['heart-phase6d-contact-sheet.svg', renderContactSheet],
    ['heart-phase6d-shortlist.svg', renderShortlistPage],
    ['heart-phase6d-width-diagnostics.svg', renderWidthSheet],
    ...ARCHS.flatMap(arch => [
      [`heart-phase6d-candidate-${arch.id}-seed-7.svg`, () => renderIndividual(arch, 7)],
      [`heart-phase6d-candidate-${arch.id}-solved-seed-7.svg`, () => renderIndividual(arch, 7, true)],
      [`heart-phase6d-candidate-${arch.id}-width-seed-7.svg`, () => renderIndividual(arch, 7, false, true)],
    ]),
  ];
  const files = [];
  for (const [name, render] of renderers) {
    const content = render();
    await writeFile(new URL(name, OUT), content, 'utf8');
    files.push([name, content]);
    console.log(`rendered ${name}`);
  }
  const manifest = {
    model: 'phase6d-1-visual-prototype-only',
    targetCorridorWorld: CORRIDOR_WORLD,
    targetCorridorSvgPx: CORRIDOR_PX,
    worldPerSvgPx: WORLD_PER_PX,
    prototypes: ARCHS.map(arch => ({ id: arch.id, title: arch.title, description: arch.description, sampleSeeds: [0, 1, 2, 7] })),
    shortlist: SHORTLIST.map(arch => ({ id: arch.id, title: arch.title })),
    widthAuditSeed: 2,
    widthAudits,
    files: files.map(([name]) => name),
    caveat: 'These SVGs are visual architecture prototypes with deterministic wall openings. The diagrams do not contain a validated region graph and do not prove connected gameplay, pencil collision, exits, or movement. PNG companions are browser raster exports.',
  };
  await writeFile(new URL('manifest.json', OUT), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(JSON.stringify({ outputDirectory: OUT.pathname, files: manifest.files.length + 1, corridorPixels: CORRIDOR_PX, prototypeArchitectures: ARCHS.map(a => a.id) }, null, 2));
}

await main();
