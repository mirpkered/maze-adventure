const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const midpoint = (points) => points.length === 1 ? points[0] : {
  x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2,
};
const distance = (points) => points.length === 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;

export function createQaBoardCamera(size, maxZoom = 3) {
  const touches = new Map();
  let box = { x: 0, y: 0, size };
  return {
    get viewBox() { return `${box.x} ${box.y} ${box.size} ${box.size}`; },
    get active() { return touches.size > 0; },
    get zoom() { return size / box.size; },
    start(id, point) {
      if (touches.has(id) || touches.size >= 2) return false;
      touches.set(id, point);
      return true;
    },
    move(id, point, rect) {
      if (!touches.has(id)) return false;
      const before = [...touches.values()];
      touches.set(id, point);
      const after = [...touches.values()];
      const side = Math.min(rect.width, rect.height);
      if (!(side > 0)) return false;
      const old = midpoint(before), next = midpoint(after);
      const oldDistance = distance(before), newDistance = distance(after);
      // Ignore singular pinch samples while the two contact points overlap.
      const edge = oldDistance >= 4 && newDistance >= 4
        ? clamp(box.size * oldDistance / newDistance, size / maxZoom, size) : box.size;
      const left = rect.left + (rect.width - side) / 2, top = rect.top + (rect.height - side) / 2;
      const x = clamp(box.x + ((old.x - left) * box.size - (next.x - left) * edge) / side, 0, size - edge);
      const y = clamp(box.y + ((old.y - top) * box.size - (next.y - top) * edge) / side, 0, size - edge);
      if (box.x === x && box.y === y && box.size === edge) return false;
      box = { x, y, size: edge };
      return true;
    },
    end(id) { touches.delete(id); },
    release() { touches.clear(); },
    reset() { touches.clear(); box = { x: 0, y: 0, size }; },
  };
}
