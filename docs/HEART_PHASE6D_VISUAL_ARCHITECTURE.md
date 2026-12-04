# Heart Phase 6D-1 — Visual Architecture Exploration

Date: 2026-12-03  
Status: **Visual concepts and comparison artifacts are ready for review. No production architecture is approved.**

## Scope and repository state

This pass is visual research only. It adds a local SVG prototype renderer and generated review assets. It does not change the production Heart registry, generator, movement, collision, Circle, Classic, other shapes, build identifier, or service-worker cache.

The working branch is `phase6d-heart-visual-architecture`, based on the Phase 6C research head `b53fa93c3279d87d02514ee58d96ce72150131d5`. At inspection, `main` and `origin/main` both pointed to `5b7ca1f56a8e23cdbd3ca76e712fefbc62694803`. This work remains local, is not merged or pushed, and was not deployed. The production Heart remains Phase 6B.

The user's Phase 6B iPhone screenshots were not available as local image files. Visual conclusions about those screenshots use the user's written feedback only. The historical implementation comparisons below were regenerated from repository code and are clearly labeled.

## Design requirements carried forward

- The user wants a recognizable, natural Heart, consistent physical passage width, and a structured maze interior at the same time.
- The silhouette determines where corridors go, not how wide they are. Narrow areas should have fewer regions or deliberate terminations, not narrower ordinary passages.
- Repeated scaled Hearts, clipped-grid interiors, sparse tube networks, and irregular obstacle islands remain rejected directions.
- Accepted Circle is a read-only design reference for clear shared walls, readable openings, and organized curved passages. It was not modified.

The Phase 6C report remains intact: [Heart Phase 6C](HEART_PHASE6C_STRUCTURED_MAZE.md). The prior work found no production-ready replacement; its research branch and artifacts were preserved.

## Silhouette exploration

The comparison includes Phase 6, rejected Phase 6B, and three independently drawn cubic outlines:

| Outline | Sampled dimensions | Approximate W/H | Visual intent |
| --- | ---: | ---: | --- |
| Phase 6 | 2.19 × 1.72 world units (reported historical values) | 1.27 | Broad lobes, deeper notch, long tapered bottom |
| Phase 6B | 1.892 × 1.578 world units (reported historical values) | 1.20 | Flatter lobes, shallow notch, long point |
| Candidate 1 — Balanced | 308 × 306 SVG px | 1.01 | Moderate notch, restrained tip |
| Candidate 2 — Rounder lobes | 324 × 308 SVG px | 1.05 | Fuller upper curves and soft notch |
| Candidate 3 — Fuller lower body | 305 × 281 SVG px | 1.09 | Compact lobes, fuller middle, shorter point |

Candidate 3 is the prototype's starting outline because it appears more proportionate than the Phase 6 extremes and retains a clear notch and recognizable point. This is a visual working choice, not user approval. It needs review at the intended gameplay scale.

Image: [silhouette comparison PNG](assets/heart-phase6d/heart-phase6d-silhouettes.png) · [SVG](assets/heart-phase6d/heart-phase6d-silhouettes.svg)

## Architecture concepts

All four concepts use the same Candidate 3 outline, a single distance-based inset for one perimeter band, the 0.150-world-unit starting spacing target, deterministic wall-opening patterns, and start/exit markers. They are drawings of possible wall systems, not playable mazes. The SVGs do not contain an authoritative region graph or validated route.

| ID | Construction | Visual review | Decision |
| --- | --- | --- | --- |
| A — Sweeping curved lanes | One Heart-following rim band; bowed cross-body lanes and staggered dividers | The lanes read as clipped horizontal rows. Lower-row spacing changes as the heart tapers. | Reject as a primary direction; too grid-like. |
| B — Twin-lobe arcs and middle spine | Local curved lobe dividers, horizontal core partitions, central connector | The horizontal core dominates and the lobe arcs read as disconnected fragments. | Reject as a primary direction. |
| C — Elliptic core and fan transitions | One rim band; independently constructed three-contour oval core; angularly ordered dividers from the inset Heart boundary to the core | Strongest relationship to Circle's curved shared-wall language; fills both lobes and lower body. The fan reads radial and becomes too wide away from the core. | Preferred visual direction for user review, with the width limitation unresolved. |
| D — Rounded-square core and fan transitions | Same outer and transition structure as C; soft superellipse core | More rectilinear core creates stronger internal contrast, but trends toward a rounded clipped-grid appearance. Fan spacing has the same limitation as C. | Alternative for comparison; less preferred visually. |

C and D are meaningfully different core shapes, but share the same transition strategy. Their three-seed contact rows demonstrate deterministic opening variation; they do not demonstrate complete seed variety or connected puzzles.

### Qualitative comparison

This is a visual review scale, not a measured score. “Strong” means the feature reads well in the static concept; “mixed” means it has visible weaknesses; “weak” means it conflicts with the design target.

| Candidate | Heart silhouette | Shared-wall maze structure | Interior use | Readability | Width consistency | Phase 6D-1 disposition |
| --- | --- | --- | --- | --- | --- | --- |
| A | Strong | Mixed | Medium | Mixed | Weak in its cross-body lanes | Reject |
| B | Strong | Weak | Medium | Weak | Weak in its row spacing | Reject |
| C | Strong | Strong | Strong | Medium | Weak in the fan transition | Preferred visual language to review |
| D | Strong | Strong | Strong | Medium | Weak in the fan transition | Alternative core to review |

These visual judgments do not imply playable quality. Width findings are the separate measurements below.

Images: [four-concept comparison PNG](assets/heart-phase6d/heart-phase6d-architecture-comparison.png) · [12-layout contact sheet PNG](assets/heart-phase6d/heart-phase6d-contact-sheet.png) · [two-concept shortlist PNG](assets/heart-phase6d/heart-phase6d-shortlist.png)

Individual clean examples: [Candidate C](assets/heart-phase6d/heart-phase6d-candidate-c-seed-7.png) · [Candidate D](assets/heart-phase6d/heart-phase6d-candidate-d-seed-7.png)

The orange route images are only drawn illustrations and are not verified solutions: [C route illustration](assets/heart-phase6d/heart-phase6d-candidate-c-solved-seed-7.png) · [D route illustration](assets/heart-phase6d/heart-phase6d-candidate-d-solved-seed-7.png). The layouts are not currently marked as solved because no graph/path validation was implemented.

## Corridor measurements

The prototype uses the accepted Circle viewBox scale as a reference:

- Target spacing: **0.150 world units**, or **25.862 SVG px** at 400 SVG px per 2.32 world units.
- The Phase 6B comparison used a ±0.015-world-unit target tolerance. The fan diagnostics fall outside that tolerance over substantial parts of both shortlisted concepts.
- The accepted Circle reference corresponds to about **22.42 CSS px** nominal corridor width at the reported 390×844 layout. Applying that same scale gives an estimate only; it is not an in-browser Heart measurement.
- Inset rim width was sampled against the rendered polygon. For seed 2, all four concepts measured 0.149998–0.151185 world units (median 0.150037).
- C's constant-normal-offset oval core sample measured 0.1508 world units. D's sampled superellipse offset also measured about 0.1508 world units at its audited sample.
- A's ordinary core-lane samples ranged 0.0759–0.1395 world units; B's ranged 0.0599–0.1679 world units. Those deviations support rejecting A/B.
- C's fan-sector diagnostic ranged 0.1002–0.2165 world units (P10 0.1037, median 0.1297, P90 0.2044). D ranged 0.1020–0.2189 (P10 0.1082, median 0.1349, P90 0.2068).

Fan values are Euclidean distances between adjacent divider samples at matched fractions along each connector. They approximate cross-sector spacing; they are not perpendicular wall-clearance measurements and do not establish pencil clearance. Even as a screening metric, the spread is too large to claim uniform ordinary passages. At the Circle-referenced display scale, this fan range is roughly 15–33 CSS px, compared with the 22.42 CSS px target. Core and rim widths look consistent, but the transition areas do not.

The width sheet annotates rim, core, and fan samples separately: [width diagnostics PNG](assets/heart-phase6d/heart-phase6d-width-diagnostics.png) · [SVG](assets/heart-phase6d/heart-phase6d-width-diagnostics.svg). The individual annotated files are [C](assets/heart-phase6d/heart-phase6d-candidate-c-width-seed-7.png) and [D](assets/heart-phase6d/heart-phase6d-candidate-d-width-seed-7.png). Raw seed-2 measurements are in [manifest.json](assets/heart-phase6d/manifest.json).

## What remains technically unproven

The prototypes establish that a single inset band can be combined visually with an independently shaped core. They also expose the central problem: a simple fan from a small core to the larger Heart perimeter changes sector spacing substantially. The next geometry iteration needs adaptive transition partitions or locally changing subdivision counts while retaining shared walls. Merely changing the core ellipse to a superellipse does not solve this.

The renderer uses sampled cubic silhouettes and sampled inward-distance contours for concept display. Ellipse levels are built by normal offsets; D uses sampled finite-difference normals. The prototype does not run robust self-intersection detection, curve collision approximation, marker-envelope clearance, a production spatial index, or an independent collision reference. Openings are deterministic visual cuts, not the result of a graph carver. There is no verified region count, connectivity, solution, dead-end metric, exit terminal proof, or procedural quality score. The displayed orange path is not validated.

For clarity, the START and EXIT markers are fixed concept locations at outer-boundary angles −2.56 and 0.68 radians. They were not selected by a route-quality search and their openings are not checked against a terminal-exit graph invariant.

The SVG files were rasterized by local Chrome headless at their declared canvas sizes. This verifies that the SVGs render and gives readable high-resolution artifacts; it is not a responsive in-game browser inspection, WebKit test, physical iPhone test, or gameplay test. No 500-seed audit was run, as required for this exploration phase.

## Shortlist and recommendation

**Preferred direction to review: Candidate C — one Heart-following perimeter band plus an independent elliptic core and adaptive band-to-core shared walls.** It most clearly echoes Circle's curved passage language without repeating scaled-down Hearts, and the oval core is visually quieter than D's rounded-square center. The actual image also makes the weakness plain: simple fan dividers create too much transition-width variation. Phase 6D-2 should not carry this exact fan geometry forward without redesigning that transition.

**Next-best alternative: Candidate D**, if the user prefers a softer, more structured central core. It has the same measured fan-width problem and its rounded-square core may feel too grid-like.

Candidates A and B are retained in the comparisons as rejected evidence, not as recommendations. User review should focus on whether the C visual language is worth refining, whether D's core is preferable, and whether the proposed heart silhouette needs adjustment. No concept is approved by this report.

## Proposed Phase 6D-2 sequence (not started)

1. Apply the user's visual selection or revisions to the silhouette and core direction.
2. Design a transition partition whose local cell spacing adapts between the heart perimeter and core; reduce subdivision count toward the lower taper instead of compressing widths.
3. Define explicit region identities and shared-wall adjacency before carving openings.
4. Use seeded spanning-tree carving, then add only deliberate loops; prove the rendered openings match graph edges and prove connectivity.
5. Measure perpendicular widths independently at lobes, notch, mid-body, taper, junctions, and openings. Add curve validity and clearance checks before production integration.
6. Integrate only after visual review, then reuse the accepted continuous movement/collision contract without changing Circle or Classic.
7. Run production-path seed, collision, restart/New, worker, regression, and browser checks; preserve the Phase 6B fallback and publish only after those checks pass.

## Artifact inventory

The full review folder is [`docs/assets/heart-phase6d/`](assets/heart-phase6d/). It contains SVG masters and PNG exports for silhouettes, the Circle/Phase 6/6B/6C comparison, all four concepts across seeds 0–2, the C/D shortlist, clean and illustrated-route seed-7 examples, width annotations, and a JSON manifest. The generator is [`scripts/phase6d/render-heart-phase6d-visuals.mjs`](../scripts/phase6d/render-heart-phase6d-visuals.mjs).

## Validation and release status

Prototype generation and Chrome SVG rasterization were completed locally. Production tests are run separately to verify this isolated research branch does not disturb the application. No production generator or registry change, build/cache change, commit to `main`, push, or deployment occurred. No physical-device test or user acceptance is claimed.
