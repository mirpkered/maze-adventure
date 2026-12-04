# Heart Phase 6C — Structured Maze Reconstruction

Date: 2026-12-03
Status: **No replacement selected. Visual development gate not passed. Public Heart remains on Phase 6B.**

## Repository baseline

Before editing, `main` and `origin/main` both pointed to `5b7ca1f56a8e23cdbd3ca76e712fefbc62694803`. The production Heart entry still resolves through `src/heart-maze.js` to `src/heart-maze-uniform.js`; the Phase 6 generator remains available as a legacy export. The experiments in this report do not change either runtime path.

The Phase 6B source report records an ordinary passage target of 0.150 world units and measured production widths with mean 0.150037, minimum 0.149941, and maximum 0.156511 across its 500-seed audit. That work establishes useful width and collision techniques. It does not establish that the maze is visually successful.

## User feedback and scope

The user rejected Phase 6B after physical iPhone play. The feedback was: “I don’t know what happened but this is what the heart puzzles look like…….. what?” The supplied screenshots were not present as accessible image files in this workspace. This report therefore uses only the user's description: flattened lobes, shallow notch, long pointed bottom, irregular tube-like passages, enclosed islands, bulbous ends, and excess unused space. No additional screenshot observations are claimed.

The accepted Circle and all Classic and other shaped maze paths were left alone. No physical-device test was performed in this pass.

## Root cause assessment

Phase 6B improved one metric while losing the maze's visual structure. Its logical scaffold selects a sparse network of route centerlines, then creates the playable area as a union of fixed-width tubes. That representation naturally produces separate branches and rounded termini. It does not partition the available interior into neighboring regions with shared walls, so it cannot by itself create the long, connected wall runs and readable wall openings the user expects from a paper maze. The uneven visual density and unused areas follow from that representation, even though ordinary tube width is nearly exact.

The Phase 6B outer contour also reads poorly according to the user's report. The logged dimensions were 1.892 by 1.578 world units with a 0.16-unit notch depth, but those numeric values did not guarantee the intended visual proportions. The screenshots themselves were unavailable, so the player's shape judgment is retained as the authoritative observation rather than inferred from those numbers.

The Phase 6B quality and clearance audit measured route and geometry properties. It did not score whether the rendered maze looked like a connected, deliberately partitioned puzzle. Uniform tube width and a connected path graph let an abstract tunnel network pass technical checks without satisfying the visual design goal.

## Architectures explored

The experiments were rendered in Chrome from the generated SVG artifacts. They are development comparisons, not production geometry and not collision-tested gameplay.

| Candidate | Evidence | Decision |
| --- | --- | --- |
| Curved band fragments | [Curved band prototype](assets/heart-phase6c-curved-band-prototype.svg) | Rejected: sparse wall fragments did not fill the usable silhouette or define a convincing maze. |
| Clipped Voronoi wall mesh | [Dense wall mesh](assets/heart-phase6c-wall-mesh-dense.svg) | Rejected: irregular cell boundaries and acute intersections looked noisy rather than deliberately designed. |
| Curved rhombic shared-wall mesh | [Rhombic comparison](assets/heart-phase6c-rhombic-prototype.svg) | Rejected: 68 regions in the inspected profile, but opened short shared edges left disconnected-looking wall fragments. A denser alignment also disconnected on some tested seeds when edges crossing the notch were rejected. |
| Curved rectangular shared-wall mesh | [Wall-first grid comparison](assets/heart-phase6c-wall-first-grid.svg) | Rejected: seeds 0, 7, 11, and 17 produced 94–96 regions and three graph cycles, but the output still read as a clipped square maze. Curving the short segments did not change that basic visual language. The earlier [curved-grid](assets/heart-phase6c-curved-grid-maze.svg) and [curvilinear-grid](assets/heart-phase6c-curvilinear-grid-prototype.svg) renders reached the same conclusion. |
| Direct normal-shift offsets | [Offset-wall prototype](assets/heart-phase6c-offset-walls.svg) | Rejected: direct vertex-normal shifts self-intersected at the concave notch. |
| Signed-distance insets | [Distance-offset comparison](assets/heart-phase6c-distance-offsets.svg) | Rejected as a maze design: it produced one loop at each tested inset of 0.15, 0.30, and 0.45 world units, then no loop at 0.60. The measured areas were 1.3492, 0.6959, and 0.1954 square units. The contours are regularized, but the rendered set still appears as repeated nested Hearts. No maze topology was built on this candidate. |

Earlier historical comparisons remain available in [the Phase 6 contact sheet](assets/heart-phase6-contact-sheet.svg), the [Phase 6C 20-layout prototype sheet](assets/heart-phase6c-contact-sheet.svg), and [the Phase 6B contact sheet](assets/heart-phase6b-uniform-width-contact-sheet.svg). The Phase 6B screenshots are based on the tracked asset and its documented renderer; no new claim about the inaccessible user-provided screenshots is made.

## Visual gate result

**Not passed.** The rhombic mesh was more complete than the tube network but still presented short broken-looking wall fragments. The rectangular mesh produced connected wall topology but looked like the rejected clipped-grid direction. Exact inward offsets corrected the spacing mathematics but repeated the heart silhouette at each inset. None of these candidates combines a natural Heart, consistent ordinary corridors, a full wall partition, and readable route choices.

The prototypes are intentionally not represented as playable. In particular, the SVGs do not establish valid exits, complete physical connectivity, pencil clearance, collision parity, restart behavior, or the 500-seed production contract. A full 500-seed audit would not be meaningful before a candidate passes this visual gate.

## Recommended next geometry experiment

The next prototype should be a **band-to-core shared-wall partition**, not a tube union or a clipped regular grid:

1. Keep the outer cubic Heart boundary as the actual perimeter.
2. Use one signed-distance inset at the nominal 0.15-unit spacing to define a single perimeter band. Regularize offset topology at the notch and tip instead of keeping self-intersecting contours.
3. Build the remaining interior as a small, adaptive curvilinear region mesh around a medial-axis or flow field. Its shared boundaries should be long, continuous wall runs that cross the interior; they should not reproduce a smaller Heart at each depth.
4. Reduce the number of lanes in the lobes, near the notch, and in the lower taper when a 0.15-unit corridor no longer fits. Terminate or merge a lane deliberately rather than squeeze it.
5. Generate a spanning-tree maze over those regions, then consider only a small number of extra openings. Every graph edge must have one matching physical wall and one opening of adequate clearance.
6. Render a 20-seed contact sheet before building the production adapter. Reject the architecture if the lanes look like tubes, a clipped grid, repeated Hearts, or large empty cavities.

This is a recommended experiment, not a selected or validated architecture. A medial-axis-based region mesh still needs a robust shared-boundary construction and topology-change policy before implementation in the live game.

## Runtime and release decision

- `src/heart-maze.js`, the Heart registry, build identifier, and service-worker cache were not changed.
- Ordinary Free Play still launches the Phase 6B Heart. The previous Phase 6 and masked-grid fallback paths remain recoverable as before.
- Circle, Classic, and the other seven shaped mazes were not modified.
- No Phase 6C production generator, movement adapter, collision path, seed audit, or 500-seed result is claimed.
- No build/cache version was advanced, no commit was made to `main`, and nothing was pushed or deployed.

The report and prototype assets preserve the findings for a follow-up implementation pass. The public Phase 6B design remains known to be visually rejected; it was kept in place because none of the alternatives was safe to activate.

## Validation performed

The prototype scripts generated the SVG comparisons locally. `npm run check` and `git diff --check` are run for the documentation and artifact changes. These checks do not convert the visual prototypes into playable maze validation.
