# Heart Maze Visual Review — Phase 6D-1B

This is a static research review package. It does not alter the game. The production Heart remains Phase 6B, and no Phase 6D-2 work has started.

## Start here

1. [Full research report](../HEART_PHASE6D1B_DISTRIBUTED_ARCHITECTURE.md)
2. [Architecture comparison PNG](../assets/heart-phase6d-1b/heart-phase6d1b-architecture-comparison.png)
3. [Twenty layout contact sheet PNG](../assets/heart-phase6d-1b/heart-phase6d1b-contact-sheet.png)
4. [F seed 7 — large unsolved PNG](../assets/heart-phase6d-1b/candidate-f-seed-7.png)
5. [F seed 7 — large graph-derived route PNG](../assets/heart-phase6d-1b/candidate-f-solved-seed-7.png)
6. [F mesh with Candidate 2 and Candidate 3 silhouettes](../assets/heart-phase6d-1b/heart-phase6d1b-f-silhouette-layout-comparison.png)
7. [F Candidate 2, seed 7 — large unsolved PNG](../assets/heart-phase6d-1b/candidate-f-candidate2-seed-7.png)
8. [E seed 7 — large unsolved PNG](../assets/heart-phase6d-1b/candidate-e-seed-7.png)
9. [E seed 7 — large graph-derived route PNG](../assets/heart-phase6d-1b/candidate-e-solved-seed-7.png)
10. [Width diagnostics PNG](../assets/heart-phase6d-1b/heart-phase6d1b-width-diagnostics.png)
11. [Regional density diagnostics PNG](../assets/heart-phase6d-1b/heart-phase6d1b-density-diagnostics.png)

## Pinned GitHub files

These links point to research commit `4aae55895192aff63afcb9ad6efa02881a88bee1`, which contains the report and complete image package.

- [Research report](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/HEART_PHASE6D1B_DISTRIBUTED_ARCHITECTURE.md)
- [Architecture comparison PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/heart-phase6d1b-architecture-comparison.png)
- [Twenty-layout contact sheet PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/heart-phase6d1b-contact-sheet.png)
- [Width diagnostics PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/heart-phase6d1b-width-diagnostics.png)
- [Density diagnostics PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/heart-phase6d1b-density-diagnostics.png)
- [Silhouette comparison PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/heart-phase6d1b-silhouettes.png)
- [F seed 7 individual maze PNG](https://github.com/mirpkered/maze-adventure/blob/4aae55895192aff63afcb9ad6efa02881a88bee1/docs/assets/heart-phase6d-1b/candidate-f-seed-7.png)

The earlier [Circle / Phase 6 / Phase 6B / Phase 6C / A–D comparison](../assets/heart-phase6d/heart-phase6d-architecture-comparison.png) and [full silhouette comparison](../assets/heart-phase6d/heart-phase6d-silhouettes.png) remain available.

## What changed in this research pass

The earlier Phase 6D report and visuals were recovered from the local research commit. There was no separate newer 6D-1B commit or remote research branch. The original C/D screenshots show long wedge-shaped fan regions around a compact center. This pass tested distributed shared-wall region meshes instead of merely changing fan angles.

The four revised prototypes cover the heart more evenly and generate connected, seeded graph mazes. C2 and D2 still look like a clipped grid. E still has row-dominant cross-body bands. F has the best measured span consistency and adapts its region count toward the taper, but its triangular cells look angular and chamber-like rather than like the intended curved pencil maze.

No candidate passes the visual gate. F is a research lead, not a user-approved direction or production recommendation.

## Architecture comparison

![C2, D2, E, and F, same Candidate 3 outline and seed where available](../assets/heart-phase6d-1b/heart-phase6d1b-architecture-comparison.png)

## Layout variation

Each row shows ten reproducible seeds for one architecture. The connected graph layouts use the Candidate 3 silhouette. The individual images above are much larger for close inspection.

![E and F layouts, seeds 0–9](../assets/heart-phase6d-1b/heart-phase6d1b-contact-sheet.png)

![F mesh with two alternative Heart outlines, same seed](../assets/heart-phase6d-1b/heart-phase6d1b-f-silhouette-layout-comparison.png)

## Width and region distribution

The measurements are prototype cell-span and shared-opening measurements, not a production collision audit. F's Candidate 3 samples had 98.2% of cell-span samples within 0.135–0.165 world units. Estimated marker-envelope clearance is not a tracer result.

![Width cross-sections and opening estimates](../assets/heart-phase6d-1b/heart-phase6d1b-width-diagnostics.png)

![Region centers in upper lobes, middle body, and lower body](../assets/heart-phase6d-1b/heart-phase6d1b-density-diagnostics.png)

## Silhouettes

Candidate 2 has fuller, rounder lobes and a softer notch. Candidate 3 has a fuller lower body and shorter tip. Neither has user approval.

![Candidate 2 and Candidate 3 at common scale](../assets/heart-phase6d-1b/heart-phase6d1b-silhouettes.png)

## Verified scope

- 52 research layouts across C2, D2, E, and F and both candidate silhouettes.
- All generated graphs were connected; seed-0 re-generation matched fingerprints.
- Breadth-first graph solutions are shown for representative E/F layouts.
- No production tracer, collision engine, worker, shape registry, movement, full seed audit, or in-game viewport was tested.
- GitHub Pages deploys only on main pushes. This research branch did not deploy the site.

See the [full report](../HEART_PHASE6D1B_DISTRIBUTED_ARCHITECTURE.md) for measurements, limitations, and the proposed next phase. Phase 6D-2 has not begun.
