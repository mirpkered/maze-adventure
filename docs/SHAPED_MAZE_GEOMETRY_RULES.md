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

## Backend choice

Classic grid, masked grid, polar Circle, and shape-conforming geometries may keep distinct topology and collision implementations. Share only the gameplay contract that is truly common; do not force a shape into a geometry family that distorts its silhouette or its corridors.

## Current Heart application

Phase 6B replaces the scaled-copy interior with a fixed-width passage network clipped to the proportionate Heart silhouette. The reusable measurement and spacing policy is documented in [Heart Phase 6B](HEART_PHASE6B_UNIFORM_CORRIDORS.md). These rules are guidance for future shapes; this update does not implement geometry for them.
