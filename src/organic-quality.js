/** Read-only raster quality measures. No production state is changed. */
export function measureOrganicRegions(maze, resolution = 112) {
  const radius = maze.geometry.radius, step = 2 * radius / resolution;
  const inside = new Uint8Array(resolution * resolution), passage = new Uint8Array(inside.length), visited = new Uint8Array(inside.length);
  let total = 0, covered = 0;
  const quadrants = Array.from({ length: 4 }, () => ({ total: 0, passage: 0 }));
  for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    const point = { x: -radius + (x + 0.5) * step, y: -radius + (y + 0.5) * step };
    if (Math.hypot(point.x, point.y) > radius) continue;
    const index = y * resolution + x, quadrant = Number(point.x >= 0) + 2 * Number(point.y >= 0);
    inside[index] = 1; total++; quadrants[quadrant].total++;
    if (maze.geometry.distanceToPassage(point) <= maze.geometry.halfWidth) { passage[index] = 1; covered++; quadrants[quadrant].passage++; }
  }
  const components = [];
  for (let index = 0; index < inside.length; index++) {
    if (!inside[index] || passage[index] || visited[index]) continue;
    const queue = [index]; visited[index] = 1;
    let touchesRim = false, perimeter = 0;
    for (let offset = 0; offset < queue.length; offset++) {
      const here = queue[offset], x = here % resolution, y = Math.floor(here / resolution);
      const neighbors = [x ? here-1 : -1, x+1 < resolution ? here+1 : -1, y ? here-resolution : -1, y+1 < resolution ? here+resolution : -1];
      for (const next of neighbors) {
        if (next < 0 || !inside[next]) { touchesRim = true; perimeter++; }
        else if (passage[next]) perimeter++;
        else if (!visited[next]) { visited[next] = 1; queue.push(next); }
      }
      // Complement regions can connect diagonally in continuous space. The
      // corridor is much wider than a pixel, so this cannot bridge a passage.
      for (const [dx,dy] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        const nx=x+dx, ny=y+dy, next=ny*resolution+nx;
        if (nx<0 || nx>=resolution || ny<0 || ny>=resolution || !inside[next]) touchesRim=true;
        else if (!passage[next] && !visited[next]) { visited[next]=1; queue.push(next); }
      }
    }
    components.push({ samples: queue.length, percent: queue.length / total * 100, area: queue.length * step * step, perimeter: perimeter * step, touchesRim });
  }
  const enclosed = components.filter(item => !item.touchesRim);
  return { resolution, interiorCoverage: covered / total * 100,
    largestUnusedRegionPercent: Math.max(0, ...components.map(item => item.percent)),
    enclosedRegionCount: enclosed.length, tinyEnclosedRegions: enclosed.filter(item => item.area < 0.006).length,
    enclosedArea: enclosed.reduce((sum, item) => sum + item.area, 0),
    largestEnclosedArea: Math.max(0, ...enclosed.map(item => item.area)),
    enclosedPerimeter: enclosed.reduce((sum, item) => sum + item.perimeter, 0),
    enclosedCompactness: enclosed.map(item => 4 * Math.PI * item.area / item.perimeter ** 2),
    quadrantCoverage: quadrants.map(item => item.passage / item.total * 100),
  };
}
