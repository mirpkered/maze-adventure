const VIEW_RADIUS = 1.16;
export const POLAR_CIRCLE_DENSITY_PROFILES = Object.freeze({
  phase5Baseline: Object.freeze({ id: 'phase5-baseline', radius: 0.92, centerRadius: 0.17,
    ringRadii: Object.freeze([0.17, 0.32, 0.47, 0.62, 0.77, 0.92]),
    sectorCounts: Object.freeze([6, 6, 12, 12, 24]), outsideDistance: 0.12, expectedPlayable: true }),
  sixBandBalanced: Object.freeze({ id: 'six-band-balanced', radius: 1.07, centerRadius: 0.17,
    ringRadii: Object.freeze([0.17, 0.32, 0.47, 0.62, 0.77, 0.92, 1.07]),
    sectorCounts: Object.freeze([6, 6, 12, 12, 24, 24]), outsideDistance: 0.06, expectedPlayable: true }),
  sevenBandExperimental: Object.freeze({ id: 'seven-band-experimental', radius: 1.07, centerRadius: 0.17,
    ringRadii: Object.freeze(Array.from({ length: 8 }, (_, index) => 0.17 + (1.07 - 0.17) * index / 7)),
    sectorCounts: Object.freeze([6, 6, 12, 12, 24, 24, 24]), outsideDistance: 0.06, expectedPlayable: false }),
  eightBandExperimental: Object.freeze({ id: 'eight-band-experimental', radius: 1.07, centerRadius: 0.17,
    ringRadii: Object.freeze(Array.from({ length: 9 }, (_, index) => 0.17 + (1.07 - 0.17) * index / 8)),
    sectorCounts: Object.freeze([6, 6, 12, 12, 24, 24, 24, 24]), outsideDistance: 0.06, expectedPlayable: false }),
});
// The released Circle uses six bands. The five-band profile remains as a
// reproducible comparison/fallback configuration; seven/eight are experiments.
const ACTIVE_DENSITY_PROFILE = POLAR_CIRCLE_DENSITY_PROFILES.sixBandBalanced;
const { radius: RADIUS, centerRadius: CENTER_RADIUS, ringRadii: RING_RADII,
  sectorCounts: SECTOR_COUNTS, outsideDistance: OUTSIDE_DISTANCE } = ACTIVE_DENSITY_PROFILE;
const CORRIDOR_WIDTH = Math.min(...RING_RADII.slice(1).map((radius, index) => radius - RING_RADII[index]));
const SVG_UNITS_PER_WORLD_UNIT = 400 / (2 * VIEW_RADIUS);
const MARKER_FILL_RADIUS = 0.0238;
const MARKER_STROKE_HALF_WIDTH = 1.5 / SVG_UNITS_PER_WORLD_UNIT;
const PENCIL_RADIUS = MARKER_FILL_RADIUS;
const INK_RADIUS = 0.0131;
// The rendered marker, ink and wall are concentric/overlapping footprints.
// Their radii are enveloped with max(), not added together. The 3px SVG marker
// outline is part of the marker footprint; the largest rendered wall stroke
// is the 2.8px outer boundary. Add the maximum chord sagitta and SVG path
// coordinate rounding error so the sampled collision wall remains conservative
// relative to the visible analytic arcs.
const PENCIL_OUTER_RADIUS = MARKER_FILL_RADIUS + MARKER_STROKE_HALF_WIDTH;
const INK_OUTER_RADIUS = INK_RADIUS;
const INTERNAL_WALL_HALF_WIDTH = 2.15 / (2 * SVG_UNITS_PER_WORLD_UNIT);
const OUTER_WALL_HALF_WIDTH = 2.8 / (2 * SVG_UNITS_PER_WORLD_UNIT);
const WALL_HALF_WIDTH = Math.max(INTERNAL_WALL_HALF_WIDTH, OUTER_WALL_HALF_WIDTH);
const ANGLE_STEP = 0.018;
const MAX_ARC_APPROXIMATION_ERROR = RADIUS * (1 - Math.cos(ANGLE_STEP / 2));
const SVG_PATH_ROUNDING_ERROR = Math.SQRT2 * 0.0005 / SVG_UNITS_PER_WORLD_UNIT;
const COLLISION_NUMERIC_MARGIN = 1e-7;
const PATH_AND_NUMERIC_MARGIN = SVG_PATH_ROUNDING_ERROR + COLLISION_NUMERIC_MARGIN;
const REQUIRED_MARKER_CLEARANCE = Math.max(PENCIL_OUTER_RADIUS, INK_OUTER_RADIUS) + PATH_AND_NUMERIC_MARGIN;
const REQUIRED_WALL_CLEARANCE = REQUIRED_MARKER_CLEARANCE + WALL_HALF_WIDTH + MAX_ARC_APPROXIMATION_ERROR;
const WALL_QUERY_RADIUS = REQUIRED_WALL_CLEARANCE + 0.005;
const DIAGNOSTIC_CLEARANCE_RANGE = 0.14;
const INDEX_BIN_SIZE = 0.10;
const TARGET_LOOPS = 2;
const MIN_DECISIONS = 3;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const copy = point => ({ x: point.x, y: point.y });
const angleOf = point => Math.atan2(point.y, point.x);
const normAngle = angle => ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

export function createPolarRandom(seed = 1) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) { value ^= text.charCodeAt(i); value = Math.imul(value, 16777619); }
  return (value >>> 0).toString(16).padStart(8, '0');
}

const pointAt = (radius, angle) => ({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });

function makeCells() {
  const cells = [{ id: 0, ring: -1, sector: 0, center: { x: 0, y: 0 } }];
  const rings = [];
  for (let ring = 0; ring < SECTOR_COUNTS.length; ring++) {
    const sectors = [];
    const inner = RING_RADII[ring], outer = RING_RADII[ring + 1], count = SECTOR_COUNTS[ring];
    for (let sector = 0; sector < count; sector++) {
      const angle = Math.PI * 2 * (sector + 0.5) / count;
      const cell = { id: cells.length, ring, sector, innerRadius: inner, outerRadius: outer, center: pointAt((inner + outer) / 2, angle) };
      cells.push(cell); sectors.push(cell);
    }
    rings.push(sectors);
  }
  return { cells, rings };
}

function makeEdge(a, b, kind, portal, details = {}) {
  const points = [copy(a.center), copy(portal), copy(b.center)];
  const length = distance(points[0], points[1]) + distance(points[1], points[2]);
  return { a: a.id, b: b.id, kind, portal: copy(portal), points, length, ...details };
}

function makeAdjacency(cells, rings) {
  const edges = [];
  const add = (a, b, kind, portal, details) => edges.push(makeEdge(a, b, kind, portal, details));
  for (let sector = 0; sector < rings[0].length; sector++) {
    const cell = rings[0][sector], angle = Math.PI * 2 * (sector + 0.5) / rings[0].length;
    add(cells[0], cell, 'center', pointAt(RING_RADII[0], angle), { ring: 0, sector });
  }
  for (let ring = 0; ring < rings.length; ring++) {
    const sectors = rings[ring], count = sectors.length, radius = (RING_RADII[ring] + RING_RADII[ring + 1]) / 2;
    for (let sector = 0; sector < count; sector++) {
      const next = (sector + 1) % count, angle = Math.PI * 2 * (sector + 1) / count;
      add(sectors[sector], sectors[next], 'sector', pointAt(radius, angle), { ring, boundarySector: sector });
    }
  }
  for (let ring = 1; ring < rings.length; ring++) {
    const inner = rings[ring - 1], outer = rings[ring], ratio = outer.length / inner.length;
    if (!Number.isInteger(ratio) || ratio > 2) throw new Error('Polar ring subdivision must be equal or double the preceding ring.');
    for (let sector = 0; sector < outer.length; sector++) {
      const innerSector = Math.floor(sector / ratio), angle = Math.PI * 2 * (sector + 0.5) / outer.length;
      add(inner[innerSector], outer[sector], 'ring', pointAt(RING_RADII[ring], angle), { boundaryRing: ring, outerSector: sector });
    }
  }
  return edges;
}

function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

function topologyFor(cells, baseEdges, random) {
  const parent = cells.map((_, index) => index), rank = cells.map(() => 0);
  const find = value => { while (parent[value] !== value) { parent[value] = parent[parent[value]]; value = parent[value]; } return value; };
  const tree = [];
  for (const edge of shuffled(baseEdges, random)) {
    let a = find(edge.a), b = find(edge.b);
    if (a === b) continue;
    if (rank[a] < rank[b]) [a, b] = [b, a];
    parent[b] = a; if (rank[a] === rank[b]) rank[a]++;
    tree.push(edge);
  }
  if (tree.length !== cells.length - 1) return null;
  const selected = [...tree], degree = cells.map(() => 0);
  for (const edge of tree) { degree[edge.a]++; degree[edge.b]++; }
  const inTree = new Set(tree.map(edge => edge.id));
  const possibleLoops = shuffled(baseEdges.filter(edge => !inTree.has(edge.id)
    && cells[edge.a].ring >= 0 && cells[edge.b].ring >= 0
    && cells[edge.a].ring < SECTOR_COUNTS.length - 1 && cells[edge.b].ring < SECTOR_COUNTS.length - 1), random);
  for (const edge of possibleLoops) {
    if (selected.length - cells.length + 1 >= TARGET_LOOPS) break;
    if (degree[edge.a] >= 4 || degree[edge.b] >= 4) continue;
    selected.push(edge); degree[edge.a]++; degree[edge.b]++;
  }
  const graph = cells.map(() => []);
  selected.forEach((edge, selectedId) => { edge.selectedId = selectedId; graph[edge.a].push(edge.b); graph[edge.b].push(edge.a); });
  return { edges: selected, graph };
}

function edgeKey(a, b) { return `${Math.min(a, b)}:${Math.max(a, b)}`; }

function indexEdges(edges) {
  return new Map(edges.map(edge => [edgeKey(edge.a, edge.b), edge]));
}

function dijkstra(source, graph, edgeLookup, cells) {
  const distances = Array(cells.length).fill(Infinity), parent = Array(cells.length).fill(null), parentEdge = Array(cells.length).fill(null), done = new Set();
  distances[source] = 0;
  while (done.size < cells.length) {
    let current = -1;
    for (let id = 0; id < cells.length; id++) if (!done.has(id) && (current < 0 || distances[id] < distances[current])) current = id;
    if (current < 0 || !Number.isFinite(distances[current])) break;
    done.add(current);
    for (const next of graph[current]) {
      if (done.has(next)) continue;
      const edge = edgeLookup.get(edgeKey(current, next));
      const cost = edge?.length ?? distance(cells[current].center, cells[next].center);
      if (distances[current] + cost < distances[next]) {
        distances[next] = distances[current] + cost; parent[next] = current; parentEdge[next] = edge.selectedId;
      }
    }
  }
  return { distances, parent, parentEdge };
}

function pathTo(target, source, result) {
  const cells = [], edges = [];
  for (let at = target; at !== null; at = result.parent[at]) {
    cells.push(at);
    if (at !== source) edges.push(result.parentEdge[at]);
  }
  return { cells: cells.reverse(), edges: edges.reverse() };
}

function measureOptionalTopology(path, graph, edges) {
  const route = new Set(path), visited = new Set(route), components = [];
  for (let id = 0; id < graph.length; id++) {
    if (visited.has(id)) continue;
    const nodes = [], queue = [id]; visited.add(id);
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]; nodes.push(current);
      for (const next of graph[current]) if (!route.has(next) && !visited.has(next)) { visited.add(next); queue.push(next); }
    }
    const members = new Set(nodes), componentEdges = edges.filter(edge => members.has(edge.a) && members.has(edge.b));
    const attachments = edges.filter(edge => members.has(edge.a) && route.has(edge.b) || members.has(edge.b) && route.has(edge.a));
    const length = componentEdges.reduce((sum, edge) => sum + edge.length, 0) + attachments.reduce((sum, edge) => sum + edge.length, 0);
    const sources = attachments.map(edge => members.has(edge.a) ? edge.a : edge.b);
    const depths = Array(graph.length).fill(Infinity);
    for (const source of sources) depths[source] = 0;
    for (let pass = 0; pass < nodes.length; pass++) for (const edge of componentEdges) {
      depths[edge.a] = Math.min(depths[edge.a], depths[edge.b] + edge.length);
      depths[edge.b] = Math.min(depths[edge.b], depths[edge.a] + edge.length);
    }
    const depth = Math.max(0, ...nodes.map(node => Number.isFinite(depths[node]) ? depths[node] : 0));
    components.push({ length, depth, nodes: nodes.length });
  }
  components.sort((a, b) => b.length - a.length);
  return components;
}

function topologyQuality(start, exit, path, pathEdgeIds, graph, edges, cells, edgeLookup) {
  const routeNodes = new Set(path), components = measureOptionalTopology(path, graph, edges);
  let meaningfulDecisions = 0, ringTransitions = 0, outerRingEdges = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const node = path[i], alternatives = graph[node].filter(next => next !== path[i - 1] && next !== path[i + 1]);
    if (alternatives.some(next => {
      const queue = [[next, 0]], seen = new Set([node]), offRoute = new Set(); let depth = 0;
      while (queue.length) {
        const [current, walked] = queue.shift();
        if (seen.has(current) || routeNodes.has(current)) { depth = Math.max(depth, walked); continue; }
        seen.add(current); offRoute.add(current); depth = Math.max(depth, walked);
        for (const neighbor of graph[current]) if (!seen.has(neighbor)) {
          const edge = edgeLookup.get(edgeKey(current, neighbor));
          queue.push([neighbor, walked + (edge?.length ?? 0)]);
        }
      }
      const firstEdge = edgeLookup.get(edgeKey(node, next));
      return offRoute.size >= 2 || (depth + (firstEdge?.length ?? 0)) >= 0.28;
    })) meaningfulDecisions++;
  }
  for (const edgeId of pathEdgeIds) {
    const edge = edges[edgeId], a = cells[edge.a], b = cells[edge.b];
    if (a.ring !== b.ring) ringTransitions++;
    if (a.ring === SECTOR_COUNTS.length - 1 && b.ring === SECTOR_COUNTS.length - 1) outerRingEdges++;
  }
  const routeCells = path.map(id => cells[id]);
  const angles = routeCells.filter(cell => cell.ring >= 0).map(cell => 2 * Math.PI * (cell.sector + 0.5) / SECTOR_COUNTS[cell.ring]);
  const quadrantCount = new Set(angles.map(angle => Math.floor(normAngle(angle) / (Math.PI / 2)))).size;
  const componentsForRoute = components;
  const startAngle = 2 * Math.PI * (cells[start].sector + 0.5) / SECTOR_COUNTS.at(-1);
  const exitAngle = 2 * Math.PI * (cells[exit].sector + 0.5) / SECTOR_COUNTS.at(-1);
  const angularSeparation = Math.abs(Math.atan2(Math.sin(startAngle - exitAngle), Math.cos(startAngle - exitAngle)));
  const solutionLength = pathEdgeIds.reduce((sum, edgeId) => sum + edges[edgeId].length, 0);
  const largestBranch = componentsForRoute[0] ?? { length: 0, depth: 0, nodes: 0 };
  const routeTransitions = Math.max(1, pathEdgeIds.length);
  const outerRingFraction = outerRingEdges / routeTransitions;
  const deadEnds = graph.filter(neighbors => neighbors.length === 1).length;
  const score = 2 * meaningfulDecisions + 0.7 * Math.min(solutionLength, 5)
    + 0.65 * Math.min(largestBranch.depth, 2) + 0.15 * Math.min(components.length, 12)
    + 0.12 * ringTransitions - 2 * outerRingFraction;
  return { solutionLength, solutionTransitions: pathEdgeIds.length, meaningfulDecisions,
    routeJunctions: path.slice(1, -1).filter(id => graph[id].length >= 3).length,
    ringTransitions, outerRingFraction, quadrantCount, angularSeparation,
    branchCount: components.length, optionalBranches: components, largestOptionalBranch: largestBranch.length,
    largestOptionalDepth: largestBranch.depth, deadEnds, cycleRank: edges.length - cells.length + 1, score };
}

function chooseEndpoints(cells, graph, edges) {
  const outerRing = SECTOR_COUNTS.length - 1;
  const starts = cells.filter(cell => cell.ring === outerRing).map(cell => cell.id);
  const exits = starts.filter(id => graph[id].length === 1);
  const edgeLookup = indexEdges(edges);
  const pairs = [];
  for (const exit of exits) {
    const shortest = dijkstra(exit, graph, edgeLookup, cells);
    for (const start of starts) {
      if (start === exit || shortest.distances[start] < 2.1) continue;
      const path = pathTo(start, exit, shortest);
      const routeCells = [...path.cells].reverse(), routeEdges = [...path.edges].reverse();
      const quality = topologyQuality(start, exit, routeCells, routeEdges, graph, edges, cells, edgeLookup);
      if (quality.solutionLength < 2.1 || quality.meaningfulDecisions < MIN_DECISIONS
        || quality.ringTransitions < 3 || quality.quadrantCount < 3
        || quality.angularSeparation < 1.05 || quality.outerRingFraction > 0.5
        || quality.largestOptionalDepth < 0.28) continue;
      pairs.push({ start, exit, path: routeCells, routeEdges, quality });
    }
  }
  pairs.sort((a, b) => b.quality.score - a.quality.score);
  return pairs;
}

function pointSegmentDistanceSquared(point, segment) {
  const t = segment.length2 ? Math.max(0, Math.min(1, ((point.x - segment.a.x) * segment.dx + (point.y - segment.a.y) * segment.dy) / segment.length2)) : 0;
  const x = point.x - segment.a.x - segment.dx * t, y = point.y - segment.a.y - segment.dy * t;
  return x * x + y * y;
}

function addSegment(collection, a, b, renderPath, wallId, wallType, wallHalfWidth, geometryMargin = PATH_AND_NUMERIC_MARGIN) {
  collection.collision.push({ a: copy(a), b: copy(b), wallId, wallType, wallHalfWidth, geometryMargin });
  if (renderPath) collection.internalPaths.push(renderPath);
}

function angleArcPath(radius, start, end, size = 400) {
  const scale = size / (2 * VIEW_RADIUS), center = size / 2, r = radius * scale;
  const a = pointAt(r, start), b = pointAt(r, end);
  return `M${(center + a.x).toFixed(3)},${(center + a.y).toFixed(3)}A${r.toFixed(3)},${r.toFixed(3)} 0 0 1 ${(center + b.x).toFixed(3)},${(center + b.y).toFixed(3)}`;
}

function linePath(a, b, size = 400) {
  const scale = size / (2 * VIEW_RADIUS), center = size / 2;
  return `M${(center + a.x * scale).toFixed(3)},${(center + a.y * scale).toFixed(3)}L${(center + b.x * scale).toFixed(3)},${(center + b.y * scale).toFixed(3)}`;
}

function buildWallGeometry(cells, rings, baseEdges, chosen) {
  const open = new Set(chosen.edges);
  const collection = { collision: [], internalPaths: [], boundaryPaths: [], nextWallId: 0 };
  const addRadial = (radius0, radius1, angle) => {
    const a = pointAt(radius0, angle), b = pointAt(radius1, angle);
    const wallId = `radial-${collection.nextWallId++}`;
    addSegment(collection, a, b, linePath(a, b), wallId, 'radial-wall', INTERNAL_WALL_HALF_WIDTH, PATH_AND_NUMERIC_MARGIN);
  };
  const addArc = (radius, start, end, boundary = false) => {
    const wallId = `${boundary ? 'boundary' : 'arc'}-${collection.nextWallId++}`;
    const wallType = boundary ? 'outer-boundary' : 'arc-wall';
    const wallHalfWidth = boundary ? OUTER_WALL_HALF_WIDTH : INTERNAL_WALL_HALF_WIDTH;
    const span = Math.max(0, end - start), steps = Math.max(1, Math.ceil(span / ANGLE_STEP));
    const geometryMargin = radius * (1 - Math.cos(span / steps / 2)) + PATH_AND_NUMERIC_MARGIN;
    let previous = pointAt(radius, start);
    for (let index = 1; index <= steps; index++) {
      const next = pointAt(radius, start + span * index / steps);
      collection.collision.push({ a: previous, b: next, wallId, wallType, wallHalfWidth, geometryMargin }); previous = next;
    }
    const path = angleArcPath(radius, start, end);
    (boundary ? collection.boundaryPaths : collection.internalPaths).push(path);
  };
  const edgeByKey = new Map(baseEdges.map(edge => [`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`, edge]));
  const isOpen = (a, b) => {
    const edge = edgeByKey.get(`${Math.min(a, b)}:${Math.max(a, b)}`);
    return edge ? open.has(edge.id) : false;
  };
  for (let sector = 0; sector < rings[0].length; sector++) {
    if (!isOpen(cells[0].id, rings[0][sector].id)) {
      const start = 2 * Math.PI * sector / rings[0].length;
      addArc(RING_RADII[0], start, 2 * Math.PI * (sector + 1) / rings[0].length);
    }
  }
  for (let ring = 0; ring < rings.length; ring++) {
    const ringCells = rings[ring], count = ringCells.length;
    for (let sector = 0; sector < count; sector++) {
      const next = (sector + 1) % count;
      if (!isOpen(ringCells[sector].id, ringCells[next].id)) addRadial(RING_RADII[ring], RING_RADII[ring + 1], 2 * Math.PI * (sector + 1) / count);
    }
  }
  for (let ring = 1; ring < rings.length; ring++) {
    const inner = rings[ring - 1], outer = rings[ring], ratio = outer.length / inner.length;
    for (let sector = 0; sector < outer.length; sector++) {
      const innerCell = inner[Math.floor(sector / ratio)], outerCell = outer[sector];
      if (!isOpen(innerCell.id, outerCell.id)) addArc(RING_RADII[ring], 2 * Math.PI * sector / outer.length, 2 * Math.PI * (sector + 1) / outer.length);
    }
  }
  const entranceCell = cells[chosen.start], exitCell = cells[chosen.exit], outerRing = rings.at(-1), outerCount = outerRing.length;
  for (const cell of outerRing) {
    if (cell.id === entranceCell.id || cell.id === exitCell.id) continue;
    addArc(RADIUS, 2 * Math.PI * cell.sector / outerCount, 2 * Math.PI * (cell.sector + 1) / outerCount, true);
  }
  return collection;
}

function buildWallIndex(segments) {
  const bins = new Map();
  for (const raw of segments) {
    const dx = raw.b.x - raw.a.x, dy = raw.b.y - raw.a.y;
    const segment = { ...raw, dx, dy, length2: dx * dx + dy * dy };
    const minX = Math.floor((Math.min(raw.a.x, raw.b.x) - WALL_QUERY_RADIUS) / INDEX_BIN_SIZE);
    const maxX = Math.floor((Math.max(raw.a.x, raw.b.x) + WALL_QUERY_RADIUS) / INDEX_BIN_SIZE);
    const minY = Math.floor((Math.min(raw.a.y, raw.b.y) - WALL_QUERY_RADIUS) / INDEX_BIN_SIZE);
    const maxY = Math.floor((Math.max(raw.a.y, raw.b.y) + WALL_QUERY_RADIUS) / INDEX_BIN_SIZE);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const key = `${x},${y}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(segment);
    }
  }
  const nearest = (point, maxDistance = WALL_QUERY_RADIUS) => {
      const minX = Math.floor((point.x - maxDistance) / INDEX_BIN_SIZE), maxX = Math.floor((point.x + maxDistance) / INDEX_BIN_SIZE);
      const minY = Math.floor((point.y - maxDistance) / INDEX_BIN_SIZE), maxY = Math.floor((point.y + maxDistance) / INDEX_BIN_SIZE);
      let nearestSquared = Infinity, nearestSegment = null; const seen = new Set();
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
        if (seen.has(segment)) continue;
        seen.add(segment);
        const candidateSquared = pointSegmentDistanceSquared(point, segment);
        if (candidateSquared < nearestSquared) { nearestSquared = candidateSquared; nearestSegment = segment; }
      }
      return nearestSegment ? { distance: Math.sqrt(nearestSquared), segment: nearestSegment } : { distance: Infinity, segment: null };
  };
  const nearestSurface = (point, maxDistance = WALL_QUERY_RADIUS) => {
    const minX = Math.floor((point.x - maxDistance) / INDEX_BIN_SIZE), maxX = Math.floor((point.x + maxDistance) / INDEX_BIN_SIZE);
    const minY = Math.floor((point.y - maxDistance) / INDEX_BIN_SIZE), maxY = Math.floor((point.y + maxDistance) / INDEX_BIN_SIZE);
    let nearestEffectiveClearance = Infinity, nearestSurfaceDistance = Infinity, nearestCenterDistance = Infinity, nearestSegment = null;
    const seen = new Set();
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const segment of bins.get(`${x},${y}`) ?? []) {
      if (seen.has(segment)) continue;
      seen.add(segment);
      const centerDistance = Math.sqrt(pointSegmentDistanceSquared(point, segment));
      const surfaceDistance = centerDistance - segment.wallHalfWidth;
      const effectiveClearance = surfaceDistance - segment.geometryMargin;
      if (effectiveClearance < nearestEffectiveClearance) {
        nearestEffectiveClearance = effectiveClearance;
        nearestSurfaceDistance = surfaceDistance;
        nearestCenterDistance = centerDistance;
        nearestSegment = segment;
      }
    }
    return nearestSegment ? { distance: nearestCenterDistance, surfaceDistance: nearestSurfaceDistance,
      effectiveSurfaceClearance: nearestEffectiveClearance, segment: nearestSegment }
      : { distance: Infinity, surfaceDistance: Infinity, effectiveSurfaceClearance: Infinity, segment: null };
  };
  return {
    nearest,
    nearestSurface,
    query(point, maxDistance = WALL_QUERY_RADIUS) {
      return nearest(point, maxDistance).distance;
    },
    get segmentCount() { let total = 0; for (const values of bins.values()) total += values.length; return total; },
  };
}

function attachQueries(maze) {
  const geometry = maze.geometry, index = buildWallIndex(geometry.collisionSegments);
  geometry.wallIndex = index;
  geometry.wallClearance = point => index.query(point, 0.5);
  geometry.nearestWallAt = (point, maxDistance = DIAGNOSTIC_CLEARANCE_RANGE) => {
    const result = index.nearestSurface(point, maxDistance), segment = result.segment;
    return segment ? { wallId: segment.wallId, wallType: segment.wallType, wallCenterDistance: result.distance,
      wallHalfWidth: segment.wallHalfWidth, wallSurfaceDistance: result.surfaceDistance,
      geometryMargin: segment.geometryMargin,
      requiredCenterClearance: Math.max(PENCIL_OUTER_RADIUS, INK_OUTER_RADIUS) + segment.wallHalfWidth + segment.geometryMargin } : null;
  };
  geometry.clearanceAt = point => {
    const nearest = index.nearestSurface(point, DIAGNOSTIC_CLEARANCE_RANGE);
    const measuredDistance = index.query(point, DIAGNOSTIC_CLEARANCE_RANGE);
    return {
    wallDistance: Math.min(measuredDistance, DIAGNOSTIC_CLEARANCE_RANGE),
    wallDistanceCapped: measuredDistance >= DIAGNOSTIC_CLEARANCE_RANGE,
    nearestWall: nearest.segment ? { wallId: nearest.segment.wallId, wallType: nearest.segment.wallType,
      wallHalfWidth: nearest.segment.wallHalfWidth, wallSurfaceDistance: nearest.surfaceDistance,
      geometryMargin: nearest.segment.geometryMargin,
      requiredCenterClearance: Math.max(PENCIL_OUTER_RADIUS, INK_OUTER_RADIUS) + nearest.segment.wallHalfWidth + nearest.segment.geometryMargin } : null,
    diagnosticSearchRange: DIAGNOSTIC_CLEARANCE_RANGE,
    requiredFootprint: REQUIRED_WALL_CLEARANCE,
    markerOuterRadius: PENCIL_OUTER_RADIUS,
    inkRadius: INK_OUTER_RADIUS,
    wallHalfWidth: WALL_HALF_WIDTH,
    arcApproximationMargin: MAX_ARC_APPROXIMATION_ERROR,
    minimumUsableCorridorWidth: geometry.minimumCorridorWidth,
    legalCenterWidth: geometry.minimumCorridorWidth - 2 * REQUIRED_WALL_CLEARANCE,
    };
  };
  geometry.isLegalPoint = (point, tolerance = 0) => {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
    const radius = Math.hypot(point.x, point.y);
    if (radius > geometry.radius + Math.max(tolerance, 1e-8)) {
      const relative = { x: point.x - maze.exit.position.x, y: point.y - maze.exit.position.y };
      const along = relative.x * maze.exit.direction.x + relative.y * maze.exit.direction.y;
      const across = Math.abs(relative.x * maze.exit.direction.y - relative.y * maze.exit.direction.x);
      return along >= -tolerance && along <= OUTSIDE_DISTANCE + tolerance
        && across <= geometry.exitCenterHalfWidth + tolerance;
    }
    const nearest = index.nearestSurface(point, WALL_QUERY_RADIUS);
    if (!nearest.segment) return true;
    return nearest.effectiveSurfaceClearance + tolerance >= Math.max(PENCIL_OUTER_RADIUS, INK_OUTER_RADIUS);
  };
  geometry.containsMazePoint = point => geometry.isLegalPoint(point);
  return maze;
}

function makeCandidate(seed, attempt) {
  const random = createPolarRandom((Number(seed) + Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  const { cells, rings } = makeCells(), baseEdges = makeAdjacency(cells, rings);
  baseEdges.forEach((edge, id) => { edge.id = id; });
  const topology = topologyFor(cells, baseEdges, random);
  if (!topology) return null;
  const pairs = chooseEndpoints(cells, topology.graph, topology.edges);
  if (!pairs.length) return null;
  const best = pairs[0], nearBest = pairs.filter(pair => pair.quality.score >= best.quality.score * 0.94);
  const selected = nearBest[Math.floor(random() * nearBest.length)];
  const mazeEdges = topology.edges;
  const walls = buildWallGeometry(cells, rings, baseEdges, { ...selected, edges: mazeEdges.map(edge => edge.id) });
  const entranceCell = cells[selected.start], exitCell = cells[selected.exit];
  const outerCount = rings.at(-1).length;
  const entranceAngle = 2 * Math.PI * (entranceCell.sector + 0.5) / outerCount;
  const exitAngle = 2 * Math.PI * (exitCell.sector + 0.5) / outerCount;
  const entrancePosition = pointAt(RADIUS, entranceAngle), exitPosition = pointAt(RADIUS, exitAngle);
  const direction = { x: Math.cos(exitAngle), y: Math.sin(exitAngle) };
  const outside = { x: exitPosition.x + direction.x * OUTSIDE_DISTANCE, y: exitPosition.y + direction.y * OUTSIDE_DISTANCE };
  const start = pointAt(RADIUS - 0.05, entranceAngle);
  const minimumCorridorWidth = Math.min(...RING_RADII.slice(1).map((radius, index) => 2 * RING_RADII[index] * Math.sin(Math.PI / SECTOR_COUNTS[index])), ...RING_RADII.slice(1).map((radius, index) => radius - RING_RADII[index]));
  const geometry = {
    model: 'polar-annular-sectors-v1', densityProfile: ACTIVE_DENSITY_PROFILE.id, radius: RADIUS, worldViewRadius: VIEW_RADIUS,
    corridorWidth: minimumCorridorWidth, halfWidth: minimumCorridorWidth / 2,
    legalRadius: minimumCorridorWidth / 2 - REQUIRED_WALL_CLEARANCE,
    pencilRadius: PENCIL_RADIUS, pencilOuterRadius: PENCIL_OUTER_RADIUS, markerStrokeHalfWidth: MARKER_STROKE_HALF_WIDTH,
    inkRadius: INK_RADIUS, wallHalfWidth: WALL_HALF_WIDTH,
    arcApproximationMargin: MAX_ARC_APPROXIMATION_ERROR, svgPathRoundingMargin: SVG_PATH_ROUNDING_ERROR,
    requiredWallClearance: REQUIRED_WALL_CLEARANCE, minimumCorridorWidth,
    exitCenterHalfWidth: Math.max(0.01, RADIUS * Math.sin(Math.PI / rings.at(-1).length) - REQUIRED_WALL_CLEARANCE),
    ringRadii: [...RING_RADII], sectorCounts: [...SECTOR_COUNTS], centerRadius: CENTER_RADIUS,
    collisionSegments: walls.collision,
    wallPaths: [walls.collision.map(segment => [segment.a, segment.b])],
    boundaryPaths: [], svgWallPaths: walls.internalPaths, svgBoundaryPaths: walls.boundaryPaths,
  };
  const maze = {
    mazeFormat: 'organic', shapeId: 'circle', shapeName: 'Circle', selectionMode: 'chosen',
    seed: Number(seed) >>> 0, attempt: attempt + 1, width: null, height: null, cells: [], mask: null,
    layoutFingerprint: hash(JSON.stringify({ profile: ACTIVE_DENSITY_PROFILE.id, radii: RING_RADII, rings: SECTOR_COUNTS, edges: mazeEdges.map(edge => [edge.a, edge.b]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), entrance: selected.start, exit: selected.exit })),
    nodes: cells.map(cell => ({ id: cell.id, ...cell.center, ring: cell.ring, sector: cell.sector, degree: topology.graph[cell.id].length })),
    edges: mazeEdges.map((edge, id) => ({ ...edge, id, points: edge.points.map(copy) })),
    graph: topology.graph, solutionNodePath: selected.path, solutionEdgePath: selected.routeEdges,
    start, entrance: { position: entrancePosition, angle: entranceAngle, edge: 'circular-boundary', cell: selected.start },
    end: { ring: exitCell.ring, sector: exitCell.sector },
    exit: { position: exitPosition, angle: exitAngle, direction, outside, edge: 'circular-boundary', cell: selected.exit },
    geometry,
    quality: { ...selected.quality, ringCount: SECTOR_COUNTS.length, sectorCounts: [...SECTOR_COUNTS], cellCount: cells.length,
      exitInternalDegree: topology.graph[selected.exit].length, exitGatedCells: 0,
      minimumCorridorWidth, minimumUsableCenterWidth: minimumCorridorWidth - 2 * REQUIRED_WALL_CLEARANCE,
      logicalEdgeCount: mazeEdges.length, nodeCount: cells.length, wallSegmentCount: walls.collision.length },
    generationAttempts: attempt + 1, generationDurationMs: 0, unitsPerSecond: 0.42,
  };
  attachQueries(maze);
  return maze;
}

/** Generates a seeded traditional circular maze from concentric annular sectors. */
export function createPolarCircleMaze({ seed = 1, selectionMode = 'chosen', maxAttempts = 28 } = {}) {
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('Polar maze seed and attempt limit must be integers.');
  if (!['chosen', 'surprise', 'qa-prototype'].includes(selectionMode)) throw new TypeError('Circle selection mode must be chosen, surprise, or qa-prototype.');
  const started = globalThis.performance?.now?.() ?? Date.now();
  let best = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = makeCandidate(seed, attempt);
    if (!candidate) continue;
    if (!best || candidate.quality.score > best.quality.score) best = candidate;
    if (attempt >= 7 && candidate.quality.score >= best.quality.score * 0.94) {
      // Keep a bounded quality search while allowing deterministic layout variety.
      best = candidate;
      break;
    }
  }
  if (!best) throw new Error(`Polar Circle seed ${seed} did not meet its route-quality requirements in ${maxAttempts} topology attempts.`);
  best.selectionMode = selectionMode;
  best.generationDurationMs = (globalThis.performance?.now?.() ?? Date.now()) - started;
  return best;
}

/** Rebuilds runtime-only spatial queries after worker transfer. */
export function hydratePolarCircleMaze(serialized) {
  if (serialized?.geometry?.model !== 'polar-annular-sectors-v1' || !Array.isArray(serialized.geometry.collisionSegments)) throw new TypeError('Serialized polar Circle geometry is incomplete.');
  return attachQueries({ ...serialized, geometry: { ...serialized.geometry } });
}

export function serializePolarCircleMaze(maze) {
  const { wallIndex, wallClearance, nearestWallAt, clearanceAt, isLegalPoint, containsMazePoint, ...geometry } = maze.geometry;
  return { ...maze, geometry };
}

export function polarPointToSvg(point, size = 400) {
  const scale = size / (2 * VIEW_RADIUS);
  return { x: (point.x + VIEW_RADIUS) * scale, y: (point.y + VIEW_RADIUS) * scale };
}

export function polarWallGeometry(maze) {
  return {
    boundaries: [...maze.geometry.svgBoundaryPaths], walls: [...maze.geometry.svgWallPaths],
    entrance: polarPointToSvg(maze.entrance.position), exit: polarPointToSvg(maze.exit.position), start: polarPointToSvg(maze.start),
  };
}

function routeFor(maze) {
  const points = [copy(maze.start)];
  const first = maze.solutionNodePath[0];
  points.push(copy(maze.nodes[first]));
  for (let index = 1; index < maze.solutionNodePath.length; index++) {
    const from = maze.solutionNodePath[index - 1], to = maze.solutionNodePath[index], edgeId = maze.solutionEdgePath[index - 1];
    const edge = maze.edges[edgeId], portal = edge.portal;
    points.push(copy(portal), copy(maze.nodes[to]));
  }
  points.push(copy(maze.exit.position), copy(maze.exit.outside));
  return points;
}

export function getPolarCircleSolutionPolyline(maze) { return routeFor(maze); }

export function validatePolarCircleMaze(maze) {
  if (maze?.mazeFormat !== 'organic' || maze.shapeId !== 'circle' || maze.geometry?.model !== 'polar-annular-sectors-v1') return false;
  if (maze.graph.length !== maze.nodes.length || maze.nodes.length !== 1 + maze.geometry.sectorCounts.reduce((sum, count) => sum + count, 0)) return false;
  const reached = new Set([0]), queue = [0];
  for (let index = 0; index < queue.length; index++) for (const next of maze.graph[queue[index]]) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  if (reached.size !== maze.nodes.length) return false;
  for (let node = 0; node < maze.graph.length; node++) for (const next of maze.graph[node]) if (!maze.graph[next]?.includes(node)) return false;
  if (maze.graph[maze.exit.cell].length !== 1 || maze.quality.exitGatedCells !== 0 || maze.quality.ringTransitions < 3) return false;
  if (maze.quality.minimumUsableCenterWidth <= 0 || maze.quality.minimumCorridorWidth < 0.14) return false;
  const beyondFinish = { x: maze.exit.outside.x + maze.exit.direction.x * 0.05, y: maze.exit.outside.y + maze.exit.direction.y * 0.05 };
  if (!maze.geometry.isLegalPoint(maze.start) || maze.geometry.isLegalPoint(beyondFinish)) return false;
  return maze.solutionNodePath[0] === maze.entrance.cell && maze.solutionNodePath.at(-1) === maze.exit.cell
    && maze.quality.meaningfulDecisions >= MIN_DECISIONS && maze.quality.solutionLength >= 2.1;
}

export const POLAR_CIRCLE_CONSTANTS = Object.freeze({
  densityProfile: ACTIVE_DENSITY_PROFILE.id,
  radius: RADIUS, viewRadius: VIEW_RADIUS, centerRadius: CENTER_RADIUS,
  ringRadii: RING_RADII, sectorCounts: SECTOR_COUNTS, corridorWidth: CORRIDOR_WIDTH,
  pencilRadius: PENCIL_RADIUS, inkRadius: INK_RADIUS, wallHalfWidth: WALL_HALF_WIDTH,
  pencilOuterRadius: PENCIL_OUTER_RADIUS, markerStrokeHalfWidth: MARKER_STROKE_HALF_WIDTH,
  arcApproximationMargin: MAX_ARC_APPROXIMATION_ERROR, svgPathRoundingMargin: SVG_PATH_ROUNDING_ERROR,
  requiredWallClearance: REQUIRED_WALL_CLEARANCE, minimumClearance: Math.min(...RING_RADII.slice(1).map((radius, index) => radius - RING_RADII[index])) - 2 * REQUIRED_WALL_CLEARANCE,
  unitsPerSecond: 0.42, targetLoops: TARGET_LOOPS, minimumDecisions: MIN_DECISIONS,
});
