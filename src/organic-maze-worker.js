import { createPolarCircleMaze, serializePolarCircleMaze } from './polar-maze.js';
import { createHeartMaze, serializeHeartMaze } from './heart-maze.js';

self.addEventListener('message', event => {
  const { requestId, shapeId = 'circle', seed, selectionMode } = event.data ?? {};
  try {
    const maze = shapeId === 'heart'
      ? createHeartMaze({ seed, selectionMode })
      : createPolarCircleMaze({ seed, selectionMode });
    self.postMessage({ requestId, maze: shapeId === 'heart' ? serializeHeartMaze(maze) : serializePolarCircleMaze(maze) });
  } catch (error) {
    self.postMessage({ requestId, error: error instanceof Error ? error.message : String(error) });
  }
});
