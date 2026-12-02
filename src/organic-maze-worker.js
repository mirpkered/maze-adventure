import { createPolarCircleMaze, serializePolarCircleMaze } from './polar-maze.js';

self.addEventListener('message', event => {
  const { requestId, seed, selectionMode } = event.data ?? {};
  try {
    const maze = createPolarCircleMaze({ seed, selectionMode });
    self.postMessage({ requestId, maze: serializePolarCircleMaze(maze) });
  } catch (error) {
    self.postMessage({ requestId, error: error instanceof Error ? error.message : String(error) });
  }
});
