# Heart Phase 6D-1C — Design-First Curved-Wall Template Research

**Status:** Exploratory research only. No production Heart, gameplay system, Circle, Classic maze, build identifier, service worker, or deployment configuration was changed.

## Executive finding

The design-first experiments produced one useful fixed curved-wall template, **G6**, and one simpler comparison, **G4**. G6 places more wall structure in the lower body than G4 and retains sampled ordinary spacing at the 0.150-world-unit target. It produces connected 94-region logical mazes from one deterministic hand-authored template.

This is a promising research direction, not a production-ready template. The maze still has several row-like arcs in the right lobe, angular-looking intersections, 30 shared wall chains that are too short to open under the prototype threshold, and one of ten layouts that failed the independent raster clearance screen after 20 extra openings. It needs further visual and physical-feasibility work before Phase 6D-2.

## Execution reconciliation

The previous Phase 6D-1B work was completed locally and published to the research-only remote branch `phase6d-heart-adaptive-transitions` at `36748055436f79546a1496e107e8a179147a3c7c`. The earlier local Phase 6C and Phase 6D visual-architecture branches are also present. The repeated planning-chat report refers to the same 1B work and commit; repository history shows no second execution or second commit for that report.

This Phase 6D-1C branch started at the verified 1B commit. `origin/main` remains `5b7ca1f56a8e23cdbd3ca76e712fefbc62694803`. The Pages workflow deploys on pushes to `main` or manual dispatch only; a research-branch push does not match its push trigger.

## Design principles carried forward

- **The silhouette determines where corridors go, not how wide they are.** Where space narrows, reduce lane count or terminate a wall family rather than squeezing ordinary passages.
- Design a reusable wall arrangement first. Let deterministic maze carving vary openings, branches, endpoints, and routes.
- Shared walls and a region-adjacency graph are useful only when they also produce a readable maze.
- Candidate F from 1B remains useful evidence for distributed, adaptive region counts and explicit shared-wall topology. Its triangular rooms are not reused as the desired visual design.
- Phase 6B's fixed-width measurements remain useful. Its tube-network appearance is rejected.

## Silhouette

The prototypes use the prior **Candidate 2** cubic outline: fuller rounded lobes, a recognizable soft central notch, a broad middle, and a shorter lower point than the rejected Phase 6B guitar-pick outline. The sampled profile bounds are approximately 322 by 315 viewBox units (about 1.02:1); notch depth is about 65 viewBox units from the lobe top. These are bounds from the authored profile, not browser DOM measurements. Candidate 3 remains a comparison option if later work finds the tip too constraining.

![Earlier and proposed Heart silhouettes](assets/heart-phase6d1c/heart-phase6d1c-silhouettes.png)

## Architectures investigated

| Template | Wall construction | Finding |
|---|---|---|
| G1 — curved strips | Sparse curved strip field, then transverse cuts | Row-dominant and too sparse in the lobes. Rejected. |
| G2 — lobe arcs and spine | Local lobe curves connected by a middle spine | Fragmentary intersections; did not read as one coherent maze. Rejected. |
| G3 — offset bands | Offset-derived interior walls | Angular, repetitive inward bands; did not resolve the contour problem. Rejected. |
| G4 — crossed authored curves | Two hand-authored cubic spines, each offset at 0.15-world-unit intervals | First useful distributed shared-wall arrangement. The lower body remains sparse and the carved result reads somewhat chevron-like. Retained as a comparison, not selected as final. |
| G5 — paired lobe arches and lower return | Two local lobe arcs plus a broad lower return | Only 14 playable regions in the representative construction; weak lobe-to-body integration and trivial route structure. Rejected. |
| **G6 — crossed curves plus lower return** | G4's two authored spine families plus a third broad lower-body return family | Best current research direction. Adds distributed lower-body walls and keeps the same authored, fixed-template approach. Still has physical-clearance failures and visual refinement needs. |

![Architecture comparison, including the accepted Circle reference](assets/heart-phase6d1c/heart-phase6d1c-architecture-comparison.png)

![Focused comparison of G4 and G6](assets/heart-phase6d1c/heart-phase6d1c-g4-g6-comparison.png)

## G6 wall template and topology

G6 has 23 authored rails: nine offsets around each of the first two cubic spine families and five offsets around the lower-body return. Each neighboring rail pair is generated at nominal 0.150-world-unit normal offsets. The three wall families cross to form a planar line arrangement; their intersections define faces. The exterior Heart boundary is part of that arrangement. The geometry is fixed for all seeds.

The prototype builds one authoritative polyline for each arrangement edge, groups consecutive shared edges into shared-wall chains, and stores stable chain IDs and two adjacent region IDs. A region-dual graph is built from those chains. Walls shorter than 0.085 world units are not eligible as maze doors. Faces below 80 viewBox square pixels are excluded as unusably small notch/tip slivers. The active graph contains 94 regions for all ten tested seeds, no same-family rail crossings, and one connected component.

Maze variation comes from deterministic depth-first spanning-tree carving and a small seed-controlled set of additional openings. The current prototype selects the leftmost perimeter region as the start and the rightmost valid boundary region as the terminal exit; endpoint selection is geometry-based and does not vary across these seeds. The exit is attached through one tree edge; its graph degree was 1 in each layout. The ten layouts have distinct sorted opening-set fingerprints and different graph-route measurements. No 500-seed production audit was performed.

![G6 primary wall families before carving](assets/heart-phase6d1c/g6-c2-lane-template.png)

![G6 full shared-wall partition](assets/heart-phase6d1c/g6-c2-partition.png)

![G6 representative deterministic layouts](assets/heart-phase6d1c/heart-phase6d1c-g6-layouts.png)

## Corridor-width measurements

The width samples measure a perpendicular cross-section from a point on one rendered, sampled rail polyline to the adjacent same-family rail. Samples near other-family intersections are omitted. This is a direct rail-to-rail measurement, but it does **not** audit every point on every carved corridor or every doorway.

| Measurement | G4 | G6 |
|---|---:|---:|
| Target centerline spacing | 0.150 | 0.150 |
| Samples | 114 | 115 |
| Minimum | 0.148728 | 0.149999 |
| P10 / median / P90 | 0.150000 / 0.150000 / 0.150000 | 0.150000 / 0.150000 / 0.150000 |
| Maximum | 0.1500002 | 0.1500001 |
| Samples in 0.135–0.165 tolerance | 100% | 100% |

With the prototype's 2.15-viewBox-pixel wall stroke, the sampled G6 open width is approximately 0.137529–0.137530 world units. Using the accepted Circle marker-envelope radius of 0.02815 world units, the corresponding calculated legal pencil-center span is approximately 0.081229–0.081230 world units: about 12.14 CSS pixels at the 390 reference and 9.96 CSS pixels at 320. Those are scale-based estimates using the Circle reference transform, not measured browser DOM values. They are slightly wider than the reported Circle legal center ranges (10.85 px at 390 and 8.65 px at 320).

The prototype's 30-unit-per-viewport-unit perimeter openings have an estimated legal center width of 14.64 CSS px at 390 and 12.02 px at 320. This estimate subtracts the marker envelope, outer-wall half-stroke, and a 0.3-pixel margin. Shared-wall door endpoint clearance has not received an independent complete audit.

![G6 perpendicular rail-spacing samples](assets/heart-phase6d1c/g6-c2-width-diagnostic.png)

## Regional structure diagnostic

To check whether the increased total region count is distributed, each active face's polygon area-centroid was assigned to a coarse screen-space zone. This is a location count, not local wall density or usable-area coverage. Candidate 2 seed 0 has: upper-left lobe 18, upper-right lobe 7, upper-middle 19, central body 27, lower body 20, and lower taper 3 regions. The unequal lobe count confirms a remaining upper-right imbalance; the additional lower-return family improved lower-body participation but did not balance both lobes.

![G6 region-centroid distribution diagnostic](assets/heart-phase6d1c/g6-c2-density-diagnostic.png)

### Width limitations

The rail measurements establish spacing for the sampled adjacent rails, not full configuration-space clearance. G6 has 187 shared-wall chains; only 157 meet the 0.085-world-unit minimum opening-chain threshold. The remaining 30 are retained as closed boundaries and contribute short fragments. Their presence is a visual and maze-carving limitation. The exact minimum, maximum, and distribution of post-carving usable door clearances were not established.

## Representative puzzle and connectivity results

Ten deterministic seeds (0–9) were generated for G4 and G6. All ten G4 graphs and all ten G6 graphs are connected, with no unvisited regions and terminal exit degree 1. G4 has 69 active regions and 69–87 open shared walls in the post-screening data. G6 has 94 active regions and 94–116 open walls after optional repairs; the clean pre-repair rendered samples use the original seed carve.

G6's depth-first graph routes range from 11 to 55 region transitions in this small sample. This is a graph statistic, not a meaningful-decision score. The prototype does not yet classify genuine player decisions, optional-branch depth, or realistic dead-end quality. The maze images show distinct seed layouts, but G6 still has some row-like upper-right arcs and angular-looking crossing patterns.

![G6 seed 1 with raster-screened geometric route](assets/heart-phase6d1c/g6-c2-maze-solved-seed-1.png)

The blue line in this image is a research-level route found by a 1-pixel raster BFS over legal pencil-center samples and the rendered wall polylines. It is **not** a production-tracer route. The separate orange graph overlay is deliberately not used as the solved showcase because region-probe-to-door polylines are not guaranteed to be a legal continuous pencil path.

## Physical feasibility screen

The independent static screen treats each closed wall as its rendered polyline with wall half-stroke; includes the larger marker/ink outer envelope (`max(marker, ink)`), 0.3 px numerical margin, and a half-cell diagonal grid slack; blocks the outer boundary except the selected perimeter openings; then BFSes legal center positions on a 1-pixel raster grid. It is a geometric plausibility screen, not the gameplay collision engine.

| Result (10 layouts) | G4 | G6 |
|---|---:|---:|
| Connected logical graphs | 10/10 | 10/10 |
| Raster-screen route after opening repairs | 10/10 | 9/10 |
| Added wall openings needed | 0,0,0,0,1,18,6,0,2,0 | 2,0,0,0,20 (failed),1,2,0,1,0 |
| Unresolved sample | None after up to 20 repairs | Seed 4 after 20 repairs |

G4's 10/10 and G6's 9/10 results depend on post-generation openings that were added specifically to find a legal raster path. A seed needing many repairs is evidence against the current topology, not proof of a robust maze. One graph-connected G6 layout remained unreachable by the raster screen. The selected representative G6 seed 1 passed without repair.

No continuous production-tracer traversal, outward completion, off-center controller test, full cap/curve-contact study, or physical iPhone test was performed.

![G6 legal-center raster clearance screen](assets/heart-phase6d1c/g6-c2-clearance-diagnostic.png)

## Comparison and recommendation

The accepted Circle remains the reference for continuous curved corridors, readable divisions, and full-area use. G6 does not copy its circular topology. It applies the fixed-geometry / seed-carved-opening principle to a Heart outline. G6's third wall family improves lower-body participation over G4, but its crossing arrangement still produces sharper, more chevron-like transitions than Circle. The upper-right lobe also carries some row-like arcs.

G6 is the strongest current template direction because it extends wall structure across both lobes, the middle body, and lower taper without repeated scaled Hearts, a central inserted maze, or passage-tube union. It remains a research candidate rather than a final design recommendation. The review should focus on whether the new curved-wall language is visually promising enough to refine, especially in the right lobe and intersections.

## Artifact inventory

Primary review files are in `docs/assets/heart-phase6d1c/`:

- `heart-phase6d1c-architecture-comparison.png/.svg` — Circle, G1–G5, and G4 comparison.
- `heart-phase6d1c-g4-g6-comparison.png/.svg` — focused G4/G6 comparison.
- `heart-phase6d1c-g6-layouts.png/.svg` — five G6 seeds.
- `g6-c2-maze-seed-1.png` — clean G6 sample; individual SVG source is in `g6/g6-c2-maze-seed-1.svg`.
- `g6-c2-maze-solved-seed-1.png` — raster-screened geometric route; source in `g6/`.
- `g6-c2-lane-template.png` and `g6-c2-partition.png` — wall-template and complete partition renders.
- `g6-c2-width-diagnostic.png` — sampled widths.
- `g6-c2-clearance-diagnostic.png` — legal-center raster screen.
- `g6/g6-c2-template-metrics.json` — 10-seed template, graph, width, and screen results.
- `g4-c2-template-metrics.json` — G4 measurements.
- `g5-c2-template-metrics.json` — rejected G5 prototype measurements.
- `scripts/phase6d1c/curved-wall-arrangement-g4.mjs`, `curved-wall-arrangement-g6.mjs`, and `render-review-package.mjs` — reproducible research generators and exports.

Historical Phase 6, 6B, 6C, 6D-1, and 6D-1B reports and artifacts remain in place.

## Proposed Phase 6D-2 sequence (not started)

1. Obtain visual direction feedback on G6 versus G4 and the silhouette.
2. Refine or reject G6's curve intersections, upper-right arcs, and short shared-wall fragments.
3. Re-audit full corridor and doorway clearance, including curve endpoints and opening joins.
4. Define serializable shared-wall and region data with stable IDs.
5. Generate fixed-template mazes deterministically in the production worker path.
6. Validate graph topology against rendered walls, then integrate the existing continuous tracer and marker-envelope collision without changing Circle.
7. Run full seeded, off-center, adversarial, restart/New, and browser regression validation.

No Phase 6D-2 production implementation has been started.
