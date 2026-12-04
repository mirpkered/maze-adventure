# Shaped Maze Geometry Rules

These rules apply to new geometry work for Maze Adventure's shaped mazes.

## Core sizing rule

**The silhouette determines where corridors go, not how wide the corridors are.**

Treat nominal passage width as an input to the geometry. If a region narrows, reduce the number of passages, end a route cleanly, or adapt the topology. Do not squeeze the remaining passages or the player's legal movement envelope to preserve a fixed band or region count.

Interior walls do not need to repeat the outside silhouette. Use bands only when their actual offsets preserve useful spacing and remain visually appropriate. Scaled copies of a concave or pointed silhouette do not imply constant physical distance between contours.

## Geometry and playability

- Measure wall-to-wall width perpendicular to the local passage direction, then account separately for visible wall strokes and the pencil/ink envelope.
- Validate physical clearances at turns, junctions, openings, concavities, and tapered ends. A nominal width alone does not prove the whole maze is comfortable to steer.
- Let junctions open naturally where routes meet. Keep ordinary corridor width stable through bends and away from those connections.
- Use one authoritative geometry source for wall drawing and collision.
- Reject self-intersections, unintended shortcuts, disconnected playable areas, pinches, and contours that create inaccessible-looking pockets.
- Keep an exit terminal: exactly one internal connection reaches its cell or node, no regions are gated behind it, and completion requires the legal outward crossing.

## Structured maze construction

- For a structured shaped maze, prefer a wall-first or region-first partition. Define neighboring playable regions and their shared walls first, then open selected shared walls to form the maze.
- The usable interior should participate in that partition. A sparse passage graph surrounded by large unpartitioned areas is not a substitute for a complete maze.
- Fixed-width passage tubes and accurate collision are necessary tools, but neither guarantees a readable maze. Judge the rendered wall network, route choices, and use of the silhouette independently.
- Prefer coherent wall-first or region-first construction over sparse passage-tube networks. The usable interior should participate in the maze structure; a small dense core surrounded by long, empty fan sectors is not a distributed maze.
- A connected region graph and good width statistics are not a visual pass. The maze must also read as one coherent puzzle, with structured walls and meaningful choices distributed across the available shape.
- Do not use a clipped or warped square lattice as a default for a curved shape. Its cells, boundary clipping, and short wall fragments can dominate the intended silhouette.
- A distance-field inset can preserve spacing through a concavity, but inward offsets can change topology. Do not repeat the silhouette at every depth; transition to a different interior partition when the offset shape remains too recognizably similar or becomes unsuitable.
- Every graph edge must correspond to one physical shared wall and one traversable opening when removed. Boundary clipping must not create unmodeled shortcuts or dangling wall endpoints.
- A band-to-core design still needs a width-controlled transition. A simple fan from a small core to a larger perimeter can create narrow sectors near the core and broad sectors near the boundary even when both bounding bands have constant width. Adapt local subdivisions or restructure the shared walls; do not call the whole maze uniform based only on rim and core measurements.
- Separate visual architecture exploration from production integration when the intended maze appearance is still uncertain. Deterministic opening patterns can compare looks, but they do not prove a connected or playable maze. Label unvalidated paths and region counts as concepts, not gameplay results.

## Backend choice

Classic grid, masked grid, polar Circle, and shape-conforming geometries may keep distinct topology and collision implementations. Share only the gameplay contract that is truly common; do not force a shape into a geometry family that distorts its silhouette or its corridors.

## Current Heart application

The public Heart currently uses the Phase 6B fixed-width passage network. Its width measurements remain useful, but the user rejected its visual and puzzle design. Phase 6C found that several simple wall-first alternatives also failed its visual gate. Phase 6D-1 explored one perimeter band with an independent oval or soft-superellipse core; the fan transition produced 0.100–0.219-world-unit sampled sector spacing against the 0.150 target. Phase 6D-1B tested distributed shared-wall meshes: the triangular region prototype reached 98.2% of sampled cell spans within tolerance and connected across the sampled seeds, but its angular cell language did not pass the visual gate. Region-span estimates are not corridor or collision proof. See [Heart Phase 6C](HEART_PHASE6C_STRUCTURED_MAZE.md), [Heart Phase 6D-1](HEART_PHASE6D_VISUAL_ARCHITECTURE.md), and [Heart Phase 6D-1B](HEART_PHASE6D1B_DISTRIBUTED_ARCHITECTURE.md). No replacement geometry is approved. These rules are guidance for future shapes and do not authorize implementation of another shape.
