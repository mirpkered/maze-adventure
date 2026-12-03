// Public Heart backend: fixed-width curved openings over clipped Voronoi cells.
export {
  createHeartMaze,
  createShapeConformingHeartMaze,
  createCurrentHeartMaze,
  createHeartMazePhase6B,
  hydrateHeartMaze,
  serializeHeartMaze,
  getHeartPassagePolyline,
  getHeartSolutionPolyline,
  validateHeartMaze,
  heartBoundaryPoint,
  heartPointToSvg,
  heartWallGeometry,
  HEART_MAZE_CONSTANTS,
} from './heart-maze-uniform.js';

// Recovery path to the previous shape-conforming generator.
export {
  createHeartMaze as createLegacyHeartMaze,
  validateHeartMaze as validateLegacyHeartMaze,
  HEART_MAZE_CONSTANTS as HEART_PHASE6_CONSTANTS,
} from './heart-maze-phase6.js';
