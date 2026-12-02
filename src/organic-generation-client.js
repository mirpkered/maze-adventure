import { hydrateOrganicCircleMaze } from './organic-maze.js';
import { hydratePolarCircleMaze } from './polar-maze.js';

/** One cancellable request owns one worker; late messages can never settle it twice. */
export function requestOrganicCircleGeneration(seed, selectionMode, { WorkerClass = globalThis.Worker } = {}) {
  let worker, settled = false, rejectRequest;
  const requestId = `${seed}-${Date.now()}`;
  const promise = new Promise((resolve, reject) => {
    rejectRequest = reject;
    if (typeof WorkerClass !== 'function') { settled = true; reject(new Error('Background maze generation is unavailable.')); return; }
    worker = new WorkerClass(new URL('./organic-maze-worker.js', import.meta.url), { type: 'module' });
    const finish = (callback, value) => {
      if (settled) return;
      settled = true; worker.terminate(); callback(value);
    };
    worker.addEventListener('message', event => {
      if (event.data?.requestId !== requestId || settled) return;
      if (event.data.error) finish(reject, new Error(event.data.error));
      else {
        try {
          const hydrate = event.data.maze?.geometry?.model === 'polar-annular-sectors-v1'
            ? hydratePolarCircleMaze : hydrateOrganicCircleMaze;
          finish(resolve, hydrate(event.data.maze));
        }
        catch (error) { finish(reject, error); }
      }
    });
    worker.addEventListener('error', event => finish(reject, new Error(event.message || 'Background maze generation failed.')));
    try { worker.postMessage({ requestId, seed, selectionMode }); }
    catch (error) { finish(reject, error); }
  });
  return { promise, cancel() {
    if (settled) return false;
    settled = true; worker?.terminate();
    rejectRequest(new DOMException('Generation cancelled.', 'AbortError'));
    return true;
  } };
}
