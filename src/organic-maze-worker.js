import { createOrganicCircleMaze, serializeOrganicCircleMaze } from './organic-maze.js';

self.addEventListener('message', event => {
  const { requestId, seed, selectionMode } = event.data ?? {};
  try {
    const maze = createOrganicCircleMaze({ seed, selectionMode });
    self.postMessage({ requestId, maze: serializeOrganicCircleMaze(maze) });
  } catch (error) {
    self.postMessage({ requestId, error: error instanceof Error ? error.message : String(error) });
  }
});
