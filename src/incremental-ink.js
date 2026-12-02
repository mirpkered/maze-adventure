const format = point => `${Number(point.x).toFixed(2)},${Number(point.y).toFixed(2)}`;

/** Bounded SVG path chunks for append-only ink; completed chunks never rebuild. */
export function createIncrementalInkPathBuffer({ maxPointsPerPath = 256 } = {}) {
  if (!Number.isInteger(maxPointsPerPath) || maxPointsPerPath < 3) throw new RangeError('Ink path chunks need at least three points.');
  let cursor = 0, chunks = [], lastMapped = null;
  return {
    get pointCount() { return cursor; },
    get chunkCount() { return chunks.length; },
    reset() { cursor = 0; chunks = []; lastMapped = null; },
    append(points, mapPoint = point => point) {
      if (!Array.isArray(points)) throw new TypeError('Ink points must be an array.');
      if (points.length < cursor) this.reset();
      const changes = new Map();
      const recordChange = (index, chunk, created) => {
        const previous = changes.get(index);
        changes.set(index, { index, d: chunk.d, created: created || Boolean(previous?.created) });
      };
      for (let index = cursor; index < points.length; index++) {
        const mapped = mapPoint(points[index]);
        const value = format(mapped);
        let chunk = chunks.at(-1);
        if (!chunk) {
          chunk = { d: `M${value}`, points: 1 };
          chunks.push(chunk);
          recordChange(0, chunk, true);
        } else if (chunk.points >= maxPointsPerPath) {
          chunk = { d: `M${format(lastMapped)} L${value}`, points: 2 };
          chunks.push(chunk);
          recordChange(chunks.length - 1, chunk, true);
        } else {
          chunk.d += ` L${value}`;
          chunk.points++;
          recordChange(chunks.length - 1, chunk, false);
        }
        lastMapped = mapped;
        cursor++;
      }
      return [...changes.values()];
    },
    get snapshot() { return chunks.map((chunk, index) => ({ index, d: chunk.d, points: chunk.points })); },
  };
}
