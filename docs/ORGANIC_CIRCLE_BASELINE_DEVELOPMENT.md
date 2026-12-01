# Organic Circle Baseline Development — Phase 4C

**Date:** 2026-12-01

**Starting `main`:** `1ac3c76f3b12333b767103ada6cafc00c6775d70`

**Development build:** `2026.12.01-organic-circle-density-1`

**Service-worker cache:** `shell-v54`

This report records the Phase 4C generator-quality development pass. The earlier Phase 4B audit and repair reports remain historical records and were not overwritten. This is development validation and browser inspection, not formal physical-device acceptance.

## Summary

The Phase 4B Circle geometry was technically sound but visually sparse: its generated passage network contained a small spatial scaffold and too few safe reconnections. That allowed long dominant routes with short side branches and left large parts of the disk unused. Phase 4C expands the organic spatial network and loop structure, improves the quality measures, and retains the existing collision, tracing, ink, and outward-exit semantics.

The public `circle` entry now generates the organic Circle. Its former masked square-grid generator remains available as `fallbackGenerator`, and the other eight public shapes continue to use their existing masked-grid generator. Circle generation from the public selection flow runs in a Web Worker so a difficult seed does not monopolize the gameplay thread. The worker returns serializable maze data; the main thread hydrates the same geometry model used by the shared organic tracer.

## Root cause and generator design

Phase 4B began with 14 sampled disk points and accepted one safe reconnection, split into two explicit passage nodes. That produced 16 final graph nodes, 16 internal edges, and cycle rank 1. Candidate scoring could accept a valid route while rewarding only modest route and branch quality. In practice, the small graph and limited cycle budget created a winding trunk with modest alternatives rather than a dense, interwoven puzzle. The historical 500-seed audit reported 4.072 mean meaningful decisions and a mean largest optional branch of 0.889 world units.

Phase 4C keeps the free-flowing spatial graph approach rather than introducing a visible lattice:

1. Seeded points are sampled in the disk with minimum point spacing.
2. A Delaunay neighbor graph supplies spatially plausible candidate connections.
3. Candidate connections are fitted to bent Bézier centerlines. Curves are rejected when they violate the corridor clearance rule or intersect nonlocal sections of the existing network.
4. A spanning tree ensures connected passage topology; seven additional safe reconnections create actual loops and alternative routes.
5. Entrance and terminal-exit portal candidates are selected from the connected network. The exit remains a degree-one terminal node; only its declared outward portal completes the maze.
6. Candidate route scoring and minimum quality gates select an entrance/exit pair. Deterministic seed and attempt streams reproduce the full maze geometry and fingerprint.

The final graph has 46 passage nodes and 52 internal edges in each accepted sample, giving cycle rank 7. `MIN_SOLUTION_LENGTH` remains 2.0 world units; the minimum route-decision requirement is 3, and the accepted graph also needs at least two optional branches and a largest branch of at least 0.52 units. These are floors, not typical output: some accepted seeds remain near the lower limit, which is visible in the lower tail of the measured decision distribution.

The renderer and collision continue to share the same union-of-curved-polyline-corridors distance field. Contour paths are derived from that field. The Phase 4C work optimizes spatial queries and contour construction without relaxing clearance. The existing pencil and ink clearance relationship, wall-stop behavior, legal redirection, permanent append-only ink, backtracking, and exact outward exit crossing remain authoritative.

## Matched before-and-after measurements

The coverage comparison below reran seeds 0–499 against the Phase 4B generator and the Phase 4C production registry generator using one identical 112-resolution circular raster method. A raster point inside the disk counts as passage when its distance to the accepted centerline network is no more than corridor half-width. The largest unused region is the largest four-neighbor connected complement, divided by all raster samples inside the disk. This matched comparison is supplemental to the original Phase 4B audit, which remains unchanged.

| Metric | Phase 4B baseline | Phase 4C result | Change |
|---|---:|---:|---:|
| Passage coverage, mean | 25.815% | 55.672% | +29.857 percentage points |
| Largest unused region, mean | 44.357% | 20.186% | −24.171 percentage points |
| Radial passage coverage, inner / middle / outer mean | 41.187% / 43.081% / 12.131% | 66.789% / 65.843% / 47.176% | Increased throughout the disk |
| Meaningful decisions, mean | 4.072 | 6.750 | +2.678 |
| Meaningful decisions, median | 4 | 7 | +3 |
| Meaningful decisions, minimum | 2 | 3 | +1 |
| Largest optional branch, mean | 0.889 units | 6.934 units | +6.045 units |
| Optional branch count, mean | 4.302 | 4.276 | −0.026; count stays similar while branches gain length |
| Solution length, mean / median | 3.577 / 3.534 units | 3.350 / 3.242 units | Slightly shorter on average; challenge is more branch-driven |

Phase 4C radial coverage remains lower near the edge than in the inner and middle bands (47.176% versus 66.789% and 65.843%). That leaves visual breathing room for the circular rim while materially improving the outer network over Phase 4B's 12.131%.

The change increases the amount of geometry explored and the number and size of actual alternatives; it does not guarantee that every maze is difficult. Phase 4C still accepts the minimum of three meaningful decisions, and the 10th percentile is five. Player feedback should determine whether the next development pass raises the quality floor or adjusts candidate scoring.

## 500-seed production audit

The durable seed-by-seed data is in [`ORGANIC_CIRCLE_PHASE4C_FINAL.json`](./ORGANIC_CIRCLE_PHASE4C_FINAL.json). The audit generated via the registered public Circle entry (`getShape('circle').generator`) for seeds 0–499, checked the public gameplay adapter and organic validator, and replayed routes through the shared authoritative tracer.

| Measure | Result |
|---|---:|
| Generated / valid / unique layouts | 500 / 500 / 500 |
| Skipped or failed samples | 0 / 0 |
| Registered public Circle adapter passes | 500/500 |
| Connected topology checks | 500/500 |
| Legal complete-route tracer replays | 500/500 |
| Curved-wall stops and redirection after collision | 500/500 each |
| Unauthorized entrance-perimeter stop checks | 500/500 |
| Premature completions / curved-wall crossings / repeated blocked ink duplicates | 0 / 0 / 0 |
| Internal nodes / edges / cycle rank | 46 / 52 / 7 in every sample |

### Complexity and coverage distribution

| Measure | Min | P10 | Median | Mean | P90 | P95 | Max |
|---|---:|---:|---:|---:|---:|---:|---:|
| Solution length (world units) | 2.298 | 2.577 | 3.242 | 3.350 | 4.251 | 4.572 | 5.540 |
| Meaningful decisions on solution | 3 | 5 | 7 | 6.750 | 8 | 9 | 11 |
| All active junctions | 12 | 15 | 17 | 16.870 | 19 | 20 | 22 |
| Optional branch count | 2 | 3 | 4 | 4.276 | 6 | 7 | 9 |
| Largest optional branch (world units) | 2.361 | 4.777 | 6.722 | 6.934 | 9.743 | 10.414 | 11.490 |
| Largest dead-end path depth (world units) | 0.520 | 1.128 | 1.622 | 1.703 | 2.371 | 2.643 | 4.199 |
| Dead ends | 4 | 7 | 9 | 9.402 | 12 | 12 | 16 |
| Passage coverage | 51.491% | 53.673% | 55.682% | 55.672% | 57.498% | 58.086% | 59.720% |
| Largest unused connected region | 11.810% | 15.757% | 19.765% | 20.186% | 25.213% | 26.593% | 32.772% |
| Generation duration (Node development machine) | 159.380 ms | 186.438 ms | 362.674 ms | 461.963 ms | 853.288 ms | 1,167.599 ms | 2,951.248 ms |
| Candidate attempts | 1 | 1 | 2 | 2.394 | 4 | 7 | 13 |

Timing values are measured in the audit environment (Windows x64, Node v24.20.0), not on an iPhone. 298/500 seeds needed retries; the maximum was 13. No audited seed failed the 96-attempt production budget. The 500 records include seed, fingerprint, topology, endpoints, route and branch measures, coverage, attempts, duration, and collision-probe outcomes.

### Representative layouts

The before/after contact sheets contain actual rendered wall geometry. The Phase 4C sheet shows seeds 0–19; Phase 4B's sheet preserves a historical sample for visual comparison.

- [Phase 4B sparse baseline examples](./assets/ORGANIC_CIRCLE_PHASE4C_BEFORE.svg)
- [Phase 4C interwoven examples](./assets/ORGANIC_CIRCLE_PHASE4C_AFTER.svg)

In the audited Phase 4C set, seed 59 (`bd131d2c`) is a weaker example: 3 decisions, route length 2.522, 3 optional branches, largest branch 9.937, coverage 55.844%, largest unused region 25.223%. It has broad optional exploration but a short correct route and only three decisions, so the intended route may be easier to identify than the average.

Seed 354 (`2e644b13`) is another low-decision example: 3 decisions, route length 2.626, 2 optional branches, largest branch 8.511, coverage 53.490%, largest unused region 21.774%.

Seed 271 (`3c6752cf`) is representative of the high-decision end: 11 decisions, route length 4.986, 8 optional branches, largest branch 2.555, coverage 56.463%, and 23.072% largest-unused-region area. Seed 12 (`b338d015`) also has 11 decisions, with a 4.072-unit solution and 5.594-unit largest branch. The full records are in the JSON audit.

### Visual review

The 20-seed contact sheet was inspected at mobile-sized browser rendering and at the application’s 390×844 layout. Phase 4C appears as a dense, interwoven network of bent passages with many alternate junctions; the Phase 4B image reads more as a winding trunk with sparse branches. The new output remains curved and spatially irregular rather than presenting a visible square lattice or concentric rings. The circular boundary, entrance, exit, ink, and pencil remain distinguishable in the application. This is desktop-browser visual inspection, not physical-device acceptance.

## Performance and responsiveness

| Timing | Phase 4B | Phase 4C | Relative change |
|---|---:|---:|---:|
| Generation mean | 105.449 ms | 461.963 ms | 4.38× |
| Generation P95 | 200.982 ms | 1,167.599 ms | 5.81× |
| Generation maximum | 371.598 ms | 2,951.248 ms | 7.94× |
| Mean attempts | 6.24 | 2.394 | 61.6% fewer |
| Maximum attempts | 28 | 13 | 53.6% fewer |

The denser candidate graph and repeated curve-clearance/contour work increase total compute even though fewer attempts are needed. The public app now generates the Circle in a module Worker, displays a short “Preparing…” state, supports cancellation, and leaves the gameplay UI thread available while generation runs. That addresses main-thread stalls in architecture; it does **not** establish iPhone generation time or eliminate the total compute cost. The worker result is structured-cloned and hydrated on the main thread; that transfer/hydration cost has not yet been measured on iPhone. The main-thread-only QA generator remains useful for reproducible diagnostics and audits.

The code also replaces repeated square-root distance checks and high-allocation contour marching work with cheaper squared-distance and allocation-reduced operations. The final 500-seed timing already includes those optimizations.

## Public integration and preservation

- Choosing Circle uses the public registry generator, then the shared organic geometry adapter and tracer.
- Surprise Me still samples only the existing eligible shape registry; Circle participates once as the registered Circle, while the other eight shapes retain their grid generators.
- **Restart** reconstructs the same maze instance and layout.
- **New** keeps Circle when it was chosen, and Surprise Me may select another eligible shape as before.
- The former masked-grid Circle generator remains exposed as the Circle registry entry’s fallback generator.
- The QA-only Organic Circle prototype remains a separate identity and is not added as a second public entry.
- Classic difficulties and the other eight public shapes retain their generation and gameplay paths.

## Browser inspection

The actual local app flow was exercised through Free Play → Shaped Mazes → Choose a Shape → Circle, then New, Restart, Back, and Surprise Me. Circle generation completed through the registered public path and the worker’s preparing state appeared while it ran. New changed the wall geometry while preserving Circle; Restart retained the exact generated maze; Back returned to shape selection; one Surprise Me trial launched Cross.

Measured browser DOM geometry for public Organic Circle:

| Viewport | Maze panel | Maze SVG | Steering Pad | Toolbar | Document overflow |
|---|---|---|---|---|---|
| 390×844 | 370.4×370.4 at (10, 156.2) | 346.8×346.8 at (21.8, 168) | 370.4×253.2 at (10, 537.8) | 370.4×44 at (10, 796) | None; document 390×844 |
| 375×812 | 355.2×355.2 at (10, 151.3) | 331.6×331.6 at (21.8, 163.1) | 355.2×243.6 at (10, 515.4) | 355.2×44 at (10, 764) | None; document 375×812 |
| 430×932 | 402.4×402.4 at (14, 183) | 378.8×378.8 at (25.8, 194.8) | 402.4×279.6 at (14, 599.4) | 390×44 at (20.2, 884) | None; document 430×932 |
| 320×700 | 300×300 at (10, 127.2) | 276.4×276.4 at (21.8, 139) | 300×210 at (10, 437) | 300×44 at (10, 652) | None; document 320×700 |

Both Traveler’s Map and Camp at Dusk were inspected at 390×844. The circle and its markers fit, the steering pad remained available, controls remained visible, and no horizontal or vertical document overflow was observed. The narrow 320×700 layout also kept the complete circle and toolbar on screen. The maze geometry is viewport-scaled within the existing display and interaction surface; this browser inspection did not prove physical steering comfort or iPhone performance. A browser completion transition was not manually forced; completion and route finalization were exercised through the 500-seed authoritative tracer audit and the existing layout-stability tests.

## Validation record

- 500/500 deterministic public Circle generation samples passed geometry and tracer validation; all were unique and none were skipped or failed.
- 500/500 solution routes completed only after the legal outward exit crossing.
- 500/500 curved-wall collision stops, legal redirections, and unauthorized entrance-boundary probes passed.
- `npm run check` and `git diff --check` are run for the release; see the release commit’s validation record for final test totals.
- Browser inspection used local desktop browser viewport emulation. No physical iPhone acceptance is claimed or required for this development phase.

## Remaining limitations and next development pass

Phase 4C improves spatial usage and branch scale substantially, while shortening the mean correct route slightly. Some seeds still fall near the minimum decision floor; quality may benefit from a lower-tail objective or increased minimum decision count, but any stricter threshold should first be tested against retry rate and worker generation duration. The audit’s 2.951-second maximum is a real desktop sample; actual mobile duration and the main-thread hydration cost remain unknown. The worker keeps generation away from the UI thread, but the experience still needs informal play feedback before calling this the accepted Organic Circle baseline.

Recommended next refinement: gather informal player feedback on a small reproducible set spanning low-, median-, and high-decision seeds, then tune candidate selection to improve the lower tail without sharply raising retries. Measure Worker generation plus hydration on a physical iPhone during that later development pass. Do not begin an Organic Heart migration until Circle’s puzzle quality has been accepted.
