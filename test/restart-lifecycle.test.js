import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const game = await readFile(new URL('../src/game.js', import.meta.url), 'utf8');
const actualFunction = name => {
  const body = game.match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(body, `missing ${name}`);
  return body[0];
};

for (const button of ['#restart-maze', '#pause-restart']) {
  test(`${button} resets the timer and invalidates the pending shaped maze`, () => {
    let now = 65_000;
    let nextInterval = 0;
    const intervals = new Map();
    const clickHandlers = new Map();
    const ui = new Map();
    const $ = id => {
      if (!ui.has(id)) ui.set(id, {
        hidden: false, value: null, textContent: '', disabled: false,
        addEventListener(type, callback) { assert.equal(type, 'click'); clickHandlers.set(id, callback); }
      });
      return ui.get(id);
    };
    $('#new-maze').textContent = 'Preparing…';
    $('#new-maze').disabled = true;
    let cancelled = 0;
    let overlayClosed = false;
    let replayed = false;
    const sandbox = {
      $, Date: { now: () => now }, document: { hidden: false, querySelectorAll: () => [] },
      getPlayableShapes: () => ['circle'], formatTime: value => Math.floor(value / 1_000),
      setInterval(callback) { const id = ++nextInterval; intervals.set(id, callback); return id; },
      clearInterval: id => intervals.delete(id),
      closeOverlay() { overlayClosed = true; sandbox.activeOverlay = null; },
      mazeCompleted: false, timerId: undefined, elapsed: 0, paused: false, activeOverlay: null,
      shapeGenerationToken: 7, shapeGenerationCancel: () => { cancelled++; },
      shapeGenerationResumeState: { wasPaused: false, timerWasRunning: true },
      makeMaze(reuse) {
        assert.equal(reuse, true);
        assert.equal(intervals.size, 0, 'old interval must be gone before rebuilding');
        assert.equal(sandbox.shapeGenerationToken, 8, 'a queued reply must be invalidated first');
        assert.equal(cancelled, 1);
        assert.equal(overlayClosed, true);
        sandbox.elapsed = 0;
        sandbox.paused = false;
        sandbox.displayTime();
        sandbox.startTimer();
        replayed = true;
      }
    };
    const bindings = game.split('\n').filter(line => line.startsWith(`$('${button}').addEventListener`));
    runInNewContext(['displayTime', 'startTimer', 'pauseTimer', 'cancelPublicShapeGeneration', 'restartCurrentMaze']
      .map(name => name === 'displayTime' ? game.match(/^function displayTime\(\).+$/m)[0] : actualFunction(name))
      .concat(bindings).join('\n'), sandbox);
    sandbox.elapsed = 65_000;
    sandbox.startTimer();
    if (button === '#pause-restart') {
      sandbox.pauseTimer();
      sandbox.paused = true;
      sandbox.activeOverlay = {};
    }
    clickHandlers.get(button)();
    assert.equal(replayed, true);
    assert.equal($('#timer').value, 0);
    now += 200;
    for (const tick of intervals.values()) tick();
    assert.equal($('#timer').value, 0);
    now += 800;
    for (const tick of intervals.values()) tick();
    assert.equal($('#timer').value, 1);
    assert.equal(intervals.size, 1);
    assert.equal($('#new-maze').textContent, 'New');
    assert.equal($('#new-maze').disabled, false);
  });
}
