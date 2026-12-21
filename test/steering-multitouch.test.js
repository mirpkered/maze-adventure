import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const game = await readFile(new URL('../src/game.js', import.meta.url), 'utf8');
const extract = name => {
  const match = game.match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(match, `missing ${name}`);
  return match[0];
};
const captureBinding = game.split('\n').find(line =>
  line.includes("window.addEventListener('pointerdown', cancelSteeringOnAdditionalTouch"));

function harness() {
  const canceled = [], ended = [], released = [], rendered = [];
  let captureListener;
  const sandbox = {
    steeringPointerType: 'touch', steeringPointerId: 12, activePointerId: 12,
    window: { addEventListener(type, listener, options) {
      assert.equal(type, 'pointerdown');
      assert.equal(options.capture, true);
      captureListener = listener;
    }},
    lastClientPointer: null, lastRawPointer: null,
    recordTraceEvent() {}, updateTraceDiagnostics() {}, stopSteeringFrameLoop() {},
    steeringController: { end(id) { ended.push(id); } },
    traceSession: { cancel(id) { canceled.push(id); } },
    steeringPad: {
      hasPointerCapture: id => id === 12,
      releasePointerCapture(id) { released.push(id); },
    },
    renderTrace() { rendered.push(true); },
    $() { return {}; },
  };
  runInNewContext([
    extract('endSteeringGesture'), extract('clearPointer'),
    extract('cancelSteeringOnAdditionalTouch'), captureBinding,
  ].join('\n'), sandbox);
  return { sandbox, canceled, ended, released, rendered, interact: captureListener };
}

test('a second touch interrupts captured touch steering exactly once', () => {
  const { sandbox, canceled, ended, released, rendered, interact } = harness();
  const second = { pointerId: 13, pointerType: 'touch', isPrimary: false };
  interact(second);
  interact({ ...second, pointerId: 14 });
  assert.equal(sandbox.steeringPointerType, null);
  assert.equal(sandbox.steeringPointerId, null);
  assert.equal(sandbox.activePointerId, null);
  assert.deepEqual(canceled, [12]);
  assert.deepEqual(ended, [12]);
  assert.deepEqual(released, [12]);
  assert.equal(rendered.length, 1, 'redraw the existing trail without resetting it');
});

test('primary, mouse and pen inputs are not canceled by the multitouch guard', () => {
  const { sandbox, canceled, interact } = harness();
  interact({ pointerType: 'touch', isPrimary: true });
  interact({ pointerType: 'pen', isPrimary: false });
  interact({ pointerType: 'mouse', isPrimary: false });
  for (const type of ['pen', 'mouse']) {
    sandbox.steeringPointerType = type;
    interact({ pointerType: 'touch', isPrimary: false });
  }
  assert.deepEqual(canceled, []);
  assert.equal(sandbox.activePointerId, 12);
});
