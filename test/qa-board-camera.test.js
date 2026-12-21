import assert from 'node:assert/strict';
import test from 'node:test';
import { createQaBoardCamera } from '../src/qa-board-camera.js';

const point = (x, y) => ({ x, y });
const rect = { left: 0, top: 0, width: 400, height: 400 };
const box = (camera) => camera.viewBox.split(' ').map(Number);

test('pinch preserves the board coordinates under a symmetric focal point', () => {
  const c = createQaBoardCamera(400);
  c.start(1, point(150, 200));
  c.start(2, point(250, 200));
  c.move(1, point(100, 200), rect);
  c.move(2, point(300, 200), rect);
  assert.equal(c.zoom, 2);
  assert.deepEqual(box(c).map(Math.round), [100, 100, 200, 200]);
});

for (const lifted of [1, 2]) {
  test(`lifting contact ${lifted} rebases pan to the remaining contact`, () => {
    const c = createQaBoardCamera(400);
    c.start(1, point(150, 200)); c.start(2, point(250, 200));
    c.move(1, point(100, 200), rect); c.move(2, point(300, 200), rect);
    const [x, y, edge] = box(c);
    c.end(lifted);
    assert.deepEqual(box(c), [x, y, edge, edge]);
    c.move(lifted === 1 ? 2 : 1, point(lifted === 1 ? 320 : 120, 200), rect);
    assert.ok(Math.abs(box(c)[0] - (x - 10)) < 1e-9);
    c.release();
    assert.equal(c.active, false);
    assert.equal(c.move(2, point(250, 200), rect), false);
    assert.equal(c.zoom, 2);
  });
}

test('camera clamps zoom and pan, never exposing blank space outside the board', () => {
  const c = createQaBoardCamera(400);
  c.start(1, point(198, 200)); c.start(2, point(202, 200));
  c.move(1, point(10, 200), rect); c.move(2, point(390, 200), rect);
  assert.equal(c.zoom, 3);
  c.end(1);
  c.move(2, point(10000, 10000), rect);
  assert.deepEqual(box(c).slice(0, 2), [0, 0]);
  c.move(2, point(-10000, -10000), rect);
  assert.deepEqual(box(c).slice(0, 2), [400 - 400 / 3, 400 - 400 / 3]);
  c.reset();
  assert.deepEqual(box(c), [0, 0, 400, 400]);
});

test('bounds use the inner square when SVG has letterboxing', () => {
  const c = createQaBoardCamera(400);
  const wide = { ...rect, left: 10, width: 600 };
  c.start(1, point(260, 200)); c.start(2, point(360, 200));
  c.move(1, point(210, 200), wide); c.move(2, point(410, 200), wide);
  assert.deepEqual(box(c).map(Math.round), [100, 100, 200, 200]);
});

test('a previously released touch cannot pan or restart camera input', () => {
  const c = createQaBoardCamera(400);
  c.start(1, point(150, 150)); c.end(1);
  assert.equal(c.move(1, point(50, 50), rect), false);
  assert.equal(c.viewBox, '0 0 400 400');
});
