/** Opt-in, local-only RAF replay samples for investigating Circle movement. */
export function createCircleMovementCapture(capacity = 300) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('Circle movement capture capacity must be a positive integer.');
  const samples = [];
  return {
    get capacity() { return capacity; },
    get length() { return samples.length; },
    reset() { samples.length = 0; },
    record(sample) {
      const fields = ['elapsedMs', 'frameIntervalMs', 'inputX', 'inputY', 'fingerDisplacementPixels', 'speedDemand',
        'requestedX', 'requestedY', 'acceptedX', 'acceptedY', 'positionX', 'positionY', 'processingMs'];
      if (!sample || fields.some(field => typeof sample[field] !== 'number' || !Number.isFinite(sample[field]))) return false;
      const entry = Object.fromEntries(fields.map(field => [field, sample[field]]));
      entry.blocked = Boolean(sample.blocked);
      entry.collision = sample.collision ? {
        reason: String(sample.collision.reason ?? '').slice(0, 48),
        wallId: sample.collision.wallId === null ? null : String(sample.collision.wallId ?? '').slice(0, 48),
        wallType: String(sample.collision.wallType ?? '').slice(0, 32),
        contactX: Number(sample.collision.contactPoint?.x ?? sample.positionX),
        contactY: Number(sample.collision.contactPoint?.y ?? sample.positionY),
        wallCenterDistance: Number.isFinite(sample.collision.wallCenterDistance) ? sample.collision.wallCenterDistance : null,
        wallSurfaceDistance: Number.isFinite(sample.collision.wallSurfaceDistance) ? sample.collision.wallSurfaceDistance : null,
      } : null;
      if (Object.entries(entry.collision ?? {}).some(([key, value]) => key.startsWith('contact') && !Number.isFinite(value))) return false;
      samples.push(entry);
      if (samples.length > capacity) samples.shift();
      return true;
    },
    get snapshot() {
      return { format: 'circle-movement-capture-v1', bounded: true, capacity, retainedSamples: samples.length,
        samples: samples.map(sample => ({ ...sample, collision: sample.collision ? { ...sample.collision } : null })) };
    },
  };
}
