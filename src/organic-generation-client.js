import { hydrateOrganicCircleMaze } from './organic-maze.js';
import { hydratePolarCircleMaze } from './polar-maze.js';
import { HEART_MAZE_CONSTANTS, hydrateHeartMaze } from './heart-maze.js';

/** One cancellable request owns one worker; late messages can never settle it twice. */
export function requestOrganicMazeGeneration(shapeId, seed, selectionMode, { WorkerClass = globalThis.Worker, timeoutMs = 45_000 } = {}) {
  let worker, deadline, settled = false, rejectRequest;
  const requestId = `${seed}-${Date.now()}`;
  const promise = new Promise((resolve, reject) => {
    rejectRequest = reject;
    if (typeof WorkerClass !== 'function') { settled = true; reject(new Error('Background maze generation is unavailable.')); return; }
    worker = new WorkerClass(new URL('./organic-maze-worker.js', import.meta.url), { type: 'module' });
    const finish = (callback, value) => {
      if (settled) return;
      settled = true; clearTimeout(deadline); worker.terminate(); callback(value);
    };
    worker.addEventListener('message', event => {
      if (event.data?.requestId !== requestId || settled) return;
      if (event.data.error) finish(reject, new Error(event.data.error));
      else {
        try {
          const model = event.data.maze?.geometry?.model;
          const hydrate = model === 'polar-annular-sectors-v1' ? hydratePolarCircleMaze
            : model === HEART_MAZE_CONSTANTS.model ? hydrateHeartMaze : hydrateOrganicCircleMaze;
          finish(resolve, hydrate(event.data.maze));
        }
        catch (error) { finish(reject, error); }
      }
    });
    worker.addEventListener('error', event => finish(reject, new Error(event.message || 'Background maze generation failed.')));
    worker.addEventListener('messageerror', () => finish(reject, new Error('Background maze generation returned an unreadable result.')));
    deadline = setTimeout(() => finish(reject, new Error('Maze generation timed out. Try again or choose another shape.')), timeoutMs);
    try { worker.postMessage({ requestId, shapeId, seed, selectionMode }); }
    catch (error) { finish(reject, error); }
  });
  return { promise, cancel() {
    if (settled) return false;
    settled = true; clearTimeout(deadline); worker?.terminate();
    rejectRequest(new DOMException('Generation cancelled.', 'AbortError'));
    return true;
  } };
}

export function requestOrganicCircleGeneration(seed, selectionMode, options = {}) {
  return requestOrganicMazeGeneration('circle', seed, selectionMode, options);
}
