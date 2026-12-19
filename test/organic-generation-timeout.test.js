import test from 'node:test';
import assert from 'node:assert/strict';
import { requestOrganicMazeGeneration } from '../src/organic-generation-client.js';

class SilentWorker {
  static latest;
  constructor() { SilentWorker.latest = this; }
  terminationCount = 0;
  addEventListener() {}
  postMessage() {}
  terminate() { this.terminationCount++; }
}

test('a silent shaped-maze worker times out and is terminated once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const request = requestOrganicMazeGeneration('heart', 7, 'chosen', { WorkerClass: SilentWorker });
  let error;
  const observed = request.promise.catch(reason => { error = reason; });
  t.mock.timers.tick(44_999);
  assert.equal(SilentWorker.latest.terminationCount, 0);
  t.mock.timers.tick(1);
  await Promise.resolve();
  try {
    assert.match(error?.message ?? '', /timed out/);
    assert.equal(SilentWorker.latest.terminationCount, 1);
    assert.equal(request.cancel(), false);
  } finally {
    request.cancel();
    await observed;
  }
});

test('cancel clears the timeout so it cannot terminate the worker twice', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const request = requestOrganicMazeGeneration('circle', 7, 'chosen', { WorkerClass: SilentWorker, timeoutMs: 25 });
  const rejected = assert.rejects(request.promise, { name: 'AbortError' });
  assert.equal(request.cancel(), true);
  t.mock.timers.tick(100);
  await rejected;
  assert.equal(SilentWorker.latest.terminationCount, 1);
});
