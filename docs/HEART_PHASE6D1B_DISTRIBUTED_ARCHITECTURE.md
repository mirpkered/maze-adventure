# Heart Phase 6D-1B — Distributed Architecture Research

Date: 2026-12-04  
Status: **Research prototypes are reproducible and graph-connected. No replacement passed the visual design gate. No production integration was performed.**

## Execution reconciliation

The repository initially had a clean worktree on phase6d-heart-visual-architecture at 925dbf69cd75eee9574a3aa7217458c570970207, parented by Phase 6C commit b53fa93c3279d87d02514ee58d96ce72150131d5. Local main and origin/main both pointed to 5b7ca1f56a8e23cdbd3ca76e712fefbc62694803. No separate Phase 6D-1B branch or newer Phase 6D-1B commit existed. The earlier Phase 6D-1 research and its images were committed locally but not published. The duplicated report therefore appears to have repeated that same local work; the repository cannot establish why.

Recovered materials include the earlier report and renderer, Circle/Phase 6/6B/6C/A–D comparison, silhouette sheet, width sheet, contact sheets, and JSON measurements. There is no standalone Circle comparison filename; the accepted Circle is included in heart-phase6d-architecture-comparison.png. The supplied iPhone comparison uploads were not present as separate files. I inspected the repository-generated equivalents and used the user's written observations for the supplied-image findings.

## Findings carried forward

- Phase 6 looked more like a traditional maze but repeated homothetic heart contours, exaggerated the lobes, and changed ordinary spacing.
- Phase 6B held tube width near 0.150 world units but looked sparse and abstract. The user rejected that appearance.
- Phase 6C produced wall fragments without a coherent interior.
- Prior A/B prototypes were row-dominant or fragmentary.
- Prior C/D used a compact ellipse or rounded-square core joined to the rim with long fan dividers. The images show wedge-shaped perimeter regions and underused lobes. Correcting fan spacing alone would not fix that imbalance.
- Accepted Circle succeeds through a complete, distributed wall partition: adjacent lanes, readable shared-wall openings, deliberate dividers, and use of the whole playable region. The target is those design principles, not circular geometry inside Heart.

The permanent rule remains: **the silhouette determines where corridors go, not how wide they are.** Reduce region count as the shape narrows; do not compress ordinary passages.

## Silhouette comparison

Candidate 2 has rounder, fuller upper lobes and a soft, traditional notch. Its sampled bounding box is about 322 × 315 SVG px (W/H ≈ 1.02). Candidate 3 has a fuller middle/lower body and shorter point, about 304 × 285 px (W/H ≈ 1.07). Candidate 1 remains in the previous sheet as a restrained alternative. Candidate 2 is the stronger traditional-outline starting point; Candidate 3 offers a shorter tip and was used for the main architecture comparison. Neither is approved.

![Prior Phase 6 and Phase 6B silhouettes plus Candidates 1–3](assets/heart-phase6d/heart-phase6d-silhouettes.png)

![Candidate 2 and Candidate 3 at a common scale](assets/heart-phase6d-1b/heart-phase6d1b-silhouettes.png)

## Architectural experiments

Each new prototype constructs shared region boundaries, builds reciprocal graph adjacency, carves a seeded depth-first spanning tree, and opens a small seeded set of additional walls. A breadth-first search on the carved graph produces the shown route. All 52 generated layouts were connected. These are research prototypes, not production gameplay or tracer validation.

| Candidate | Construction and sample | Width evidence | Visual assessment |
| --- | --- | --- | --- |
| C2 — distributed elliptical field | Smoothly rotated quadrilateral mesh; 6 layouts across two silhouettes | Candidate 3 cell-span proxy: 0.1192–0.1814 u; 84.1% within 0.135–0.165 u | Uses the whole heart and avoids a small core, but orthogonal runs still resemble a clipped grid. Reject. |
| D2 — adaptive rounded field | Smooth shear/rounded quadrilateral mesh; 6 layouts | Candidate 3: 0.1382–0.1635 u; 100% within target | Best quad width result, but the image remains an obvious cell grid and does not read as a curved pencil maze. Reject. |
| E — distributed swept regions | Swayed, oblique quadrilateral shared-wall mesh; 20 layouts | Candidate 3: 0.1382–0.1710 u; 86.6% within target; carved opening minimum 0.1375 u | Structure reaches both lobes and lower body, but repeated cross-body bands dominate. Reject. |
| F — adaptive curved triangular regions | Smoothly warped triangular region mesh; 20 layouts | Candidate 3: 0.1476–0.1653 u; 98.2% within target; estimated legal cell-center span 10.49 CSS px at 390 and 8.60 px at 320 | Strongest distribution and width result. The triangular cell rhythm is angular and chamber-like, not the desired flowing maze. Research lead only. |

Original A/B and C/D images remain in the prior comparison. Revised C2/D2 were tested as shared-wall region layouts, not merely re-angled C/D fan drawings. Their cell graphs cover the heart, but their visible grid language remains the failure.

![Original C/D and revised C2/D2 with E/F prototypes](assets/heart-phase6d-1b/heart-phase6d1b-architecture-comparison.png)

![Twenty deterministic E/F layouts: seeds 0–9 for each](assets/heart-phase6d-1b/heart-phase6d1b-contact-sheet.png)

![F mesh with Candidate 2 and Candidate 3 silhouettes, same seed](assets/heart-phase6d-1b/heart-phase6d1b-f-silhouette-layout-comparison.png)

## Measurements and distribution

The target is 0.150 world units with a 0.135–0.165 tolerance. The SVG scale is 172.41 SVG px/world unit. Screen estimates use the previously reported Circle scale of 149.47 CSS px/world unit at 390 and a proportional 320-wide reference. These are calculations, not browser DOM measurements.

F, Candidate 3, seed 7:

- 145 triangular regions, 197 shared adjacencies, 145 carved openings, and one extra cycle.
- 47 solution transitions; graph-derived route length is about 4.831 world units.
- Seven route regions have degree three or greater. This is a junction-count proxy, not a validated player decision count.
- 435 cell-altitude samples: min 0.1476, P10 0.1480, median 0.1511, mean 0.1535, P90 0.1629, max 0.1653 world units; 98.2% within target.
- The minimum span estimate gives 10.49 CSS px of legal cell-center travel at the 390 reference and 8.60 px at 320, using the accepted Circle marker-envelope plus wall-half-width values.
- The shortest carved shared edge is 0.1674 world units. Subtracting the same footprint twice gives estimated portal center range 13.45 CSS px at 390 and about 11.03 px at 320.

These are geometry-screening proxies. Triangle regions are not uniform corridor centerlines. No production swept-collision reference was run; acute corners and wall-end behavior remain unverified.

F's disjoint region-center counts for seed 7 are upper-left 27, upper-right 29, middle-left 34, middle-right 33, lower-left 11, lower-right 11. The lower count follows the taper instead of shrinking nominal region size. E's corresponding counts are 17, 16, 20, 20, 8, and 8. Broad spatial use does not prove corridor readability.

The width image uses short blue cross-sections. The density sheet uses color-coded region centers, not a claim of complete physical-area coverage.

![Cell-span and carved-opening diagnostics](assets/heart-phase6d-1b/heart-phase6d1b-width-diagnostics.png)

![Regional distribution across the Heart](assets/heart-phase6d-1b/heart-phase6d1b-density-diagnostics.png)

## Prototype integrity and puzzle sampling

Candidate 3 sample results:

- C2: 3/3 connected, 3 unique fingerprints, 88 regions each.
- D2: 3/3 connected, 3 unique fingerprints, 88 regions each.
- E: 10/10 connected, 10 unique fingerprints, 86 regions each.
- F: 10/10 connected, 10 unique fingerprints, 145 regions each.

The same respective sample counts were generated for Candidate 2, for 52 layouts total. Re-generation matched the seed-0 fingerprint for every architecture. F Candidate 3 had 145 regions and 145–150 openings; mean route-junction proxy was 9.3 and mean graph route length was 3.969 world units. E's corresponding means were 4.6 and 2.326. These graph statistics should not be compared directly with Circle's production quality scores.

F's larger region count reflects a denser triangular adjacency mesh, not proven puzzle quality. Extra openings equal the graph cycle rank; some C2/D2/E seeds have no loops. No terminal-exit rule or outward boundary crossing was implemented. The drawn endpoints identify boundary-side regions but do not prove a legal exit.

Local generation time for ten Candidate 3 layouts averaged about 6.3 ms for E and 7.8 ms for F; P95 was 16.3 ms and 14.0 ms. These workstation script timings omit worker serialization, application hydration, and gameplay rendering.

## Visual gate and recommendation

The visual gate is **not passed**. C2/D2 retain clipped-grid characteristics; E is band/row dominant; F uses the full silhouette with strong width consistency but is an angular triangular-cell maze rather than a natural curved corridor maze. None currently matches the accepted Circle wall language and the intended Heart simultaneously.

**Research lead:** F, because its region count adapts toward the lower tip, sample graphs connect and vary, both lobes and the body are used, and 98.2% of sampled cell spans meet the width band. It needs a different visual treatment before it should be considered for Phase 6D-2.

**No next-best production candidate is recommended.** E is the closest alternative in broad structure, but its row-like walls and 86.6% width-band rate remain weak. The user should review the images before selecting a direction.

### Large clean examples

![F, seed 7, unsolved](assets/heart-phase6d-1b/candidate-f-seed-7.png)

![F, seed 7, graph-derived solution](assets/heart-phase6d-1b/candidate-f-solved-seed-7.png)

![E, seed 7, unsolved](assets/heart-phase6d-1b/candidate-e-seed-7.png)

![E, seed 7, graph-derived solution](assets/heart-phase6d-1b/candidate-e-solved-seed-7.png)

Solved overlays follow breadth-first paths through carved graph openings. They are not produced by a continuous movement tracer and do not claim a legal outward exit.

## Phase 6D-2 preparation (not started)

1. Get the user's visual direction from these images.
2. If F is selected, replace the angular region language with smoother shared boundaries while retaining adaptive occupancy; remeasure widths after that change.
3. If another architecture is selected, address its specific visual and width failure rather than carrying its current mesh forward unchanged.
4. Define stable region IDs, exact shared wall paths, and adaptive neighbor relationships. Prove graph edges correspond to rendered openings.
5. Test continuous marker-envelope clearance independently at joins, acute corners, openings, and the lower tip before production tracer integration.
6. Add terminal exit semantics, deterministic generation, worker lifecycle, restart/New, and Heart registry integration only after visual approval.
7. Run full seeded, movement, browser, Circle, Classic, and shaped-maze regressions for the eventual implementation.

## Artifact inventory

Research generator: scripts/phase6d/render-heart-phase6d-1b-prototypes.mjs  
New SVG/PNG/JSON package: docs/assets/heart-phase6d-1b/  
Previous comparison assets: docs/assets/heart-phase6d/  
Mobile review index: docs/heart-phase6d-review/README.md

Chrome headless rendered the SVG sources as PNGs at their declared dimensions. This was static rendering, not an in-game browser viewport review, WebKit check, physical iPhone test, or user acceptance.

## Repository and validation status

Changes are limited to research scripts, documentation, and image assets. No src files, active Heart registration, Circle, Classic, other shapes, build metadata, service worker, or deployment configuration were changed. No 500-seed audit, production collision comparison, movement test, or application viewport QA was run.

The Pages workflow was inspected and its push trigger is explicitly limited to main. A research-branch push cannot trigger this workflow. No main merge or deployment is planned.
