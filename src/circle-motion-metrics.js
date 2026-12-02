const percentile = (values, fraction) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))];
};

/** QA-only bounded frame samples; no pointer events are persisted individually. */
export function createCircleMotionMetrics(capacity = 300) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('Motion sample capacity must be a positive integer.');
  const samples = [];
  return {
    record(sample) {
      if (!sample || Object.values(sample).some(value => typeof value !== 'number' || !Number.isFinite(value))) return false;
      samples.push({ ...sample });
      if (samples.length > capacity) samples.shift();
      return true;
    },
    reset() { samples.length = 0; },
    get snapshot() {
      const metric = key => {
        const values = samples.map(sample => sample[key]).filter(Number.isFinite);
        return values.length ? { median: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99), max: Math.max(...values) } : null;
      };
      return {
        bounded: true, capacity, retainedSamples: samples.length,
        frameProcessingMs: metric('frameProcessingMs'), collisionQueryMs: metric('collisionQueryMs'),
        inkRenderMs: metric('inkRenderMs'), requestedDistance: metric('requestedDistance'),
        acceptedDistance: metric('acceptedDistance'), frameIntervalMs: metric('frameIntervalMs'),
        requestedSpeed: metric('requestedSpeed'), acceptedSpeed: metric('acceptedSpeed'),
        collisionFrames: samples.filter(sample => sample.blocked === 1).length,
        geometryQueries: samples.reduce((sum, sample) => sum + sample.geometryQueries, 0),
      };
    },
  };
}
