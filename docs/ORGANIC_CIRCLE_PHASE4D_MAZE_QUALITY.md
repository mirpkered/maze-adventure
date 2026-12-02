# Organic Circle Phase 4D — maze-quality reconstruction

Date: 2026-12-02. Starting main and origin/main: `adafeecc13eb72453d426ba21eedf4b90219f706`.

Development build: `2026.12.02-organic-circle-maze-quality-1`; service-worker cache: `shell-v55`.

## A — Root cause

### Confirmed geometry defect

Phase 4C drew the boundary of the **union** of corridor tubes, but classified legal pencil centers by reducing each individual tube radius. Erosion does not distribute over a union: a pencil can fit in the broad space where several tubes join even when its center lies outside every individually shrunken tube. The resulting rejection is an actual mismatch between the visible junction and the legal center region. This is distinct from an ordinary wall collision or an opening too small for the pencil footprint.

The reproducible seed-0 comparison in `ORGANIC_CIRCLE_PHASE4D_CLEARANCE.json` and its SVG diagnostic found 221 sampled Phase 4C positions where the full reserved footprint plus contour tolerance fitted between visible boundaries but the old rule rejected the center. One recorded point is (-0.160, -0.736): distance to the nearest displayed wall is 0.09544 world units, while the old centerline-distance rule rejects it at distance 0.03048. The required pencil-plus-ink allowance is 0.0369. The corrected seed-0 probe reports zero such mismatches. This is evidence for a genuine defect; the exact iPhone screenshot seed is unknown, so it cannot explain every reported collision conclusively.

The nominal old passage width was 0.13 world units. With pencil radius 0.0238 and ink allowance 0.0131 reserved on both sides, its permitted straight-passage center width was only 0.0562. At a 346.8-CSS-pixel SVG, that is about 8.4 CSS pixels of lateral center travel. This narrow allowance made the defect and difficult junctions more noticeable.

### Confirmed design weaknesses

The random Delaunay graph and individually fitted bends prioritized safe dense connectivity, then added seven cycles. Edges sharing a node were entirely exempt from mutual separation checks. Acute and closely grouped forks formed irregular union pockets and small wall islands. The scoring rewarded density, raw route junctions, aggregate optional-component length, and short routes with alternatives. It did not distinguish a short obvious stub from a substantial decision, penalize awkward junction angles, or demand a journey across the circle. A 6.934-unit optional component could contain several branches and loops; it was not a 6.934-unit dead-end excursion.

The Phase 4C 500-seed audit remains unchanged. Its 500 valid graph/tracer routes proved those particular legal replays, but did not prove that every broad-looking pocket offered the expected steering freedom.

## B — Generator redesign

The generator now creates a maze first on a hidden, deformed three-valent honeycomb scaffold. Integer vertex identities avoid floating-point coordinate deduplication ambiguity. Random rotation and a small continuous deformation vary the embedding; a randomized depth-first spanning tree varies the actual passage choices. Exactly one additional connection is selected with a minimum alternate-route length, replacing the previous seven-cycle network.

The scaffold is not exposed as square cells. At every forced degree-two bend, the actual passage centerline follows a sampled quadratic curve through the two incident half-edges. Both halves share the same midpoint and tangent. Three-way forks stay explicit and well separated. Near-rim dead-end tips are shortened by 0.025 world units where necessary; this prevents an otherwise comfortable corridor from ending too close to the outer wall. The visual sample now reads as flowing corridors, with occasional recognizably hexagonal remnants around the single island.

### Hard constraints

- Exactly 42 graph nodes and 42 internal edges, one cycle, degree no greater than three.
- Connected reciprocal graph and continuous intended passage geometry.
- Nonincident corridor centerlines retain at least 0.1856 world units of separation; the visible corridor width is 0.16.
- Shared-edge separation exemption is bounded to the junction neighborhood; all junction angles must be at least 90 degrees. Audited output is materially above that floor.
- The complete reserved footprint remains 0.0369 world units. It has not been reduced.
- The collision query requires the center to be inside the same passage union and at least 0.0369 + 0.004 units from its wall contour, including the rim. The 0.004 addition bounds contour tessellation error conservatively.
- Every sampled internal centerline point must retain at least 0.0609 units of wall clearance; both 0.02-unit normal offsets must also be legal. Failed candidates are rejected.
- Terminal exit with one internal connection, no regions gated behind it, and completion only after the declared outward circular-boundary crossing.
- Entrance/exit angular separation at least 1.9 radians (about 109 degrees), route visits at least three quadrants, and at most half the sampled route lies beyond radius 0.74.
- Internal shortest route length at least 3.0 world units, at least four substantial choices, at least two optional components, largest optional component at least 0.52 units.
- Bounded search: at most 96 candidate attempts. Failure retains the current game and reports preparation failure; it does not substitute fake geometry.

### Quality ranking and definitions

Only candidates passing safety and route floors are ranked. The score remains explicit: `2 × substantial decisions + 0.7 × min(solution length, 5) + 0.5 × min(largest optional component, 3) + 0.2 × min(optional components, 10)`. A seeded choice among pairs within 88% of the best score retains endpoint variation.

A **raw route junction** is a route node with at least three internal neighbors. A **substantial decision** requires an alternative beyond the previous and next solution nodes with at least 0.38 world units of exploration before termination or rejoining the route. Short forced bends and one-edge decorative stubs cannot satisfy the minimum. The old and new decision counts therefore have different definitions; raw junction counts are reported separately for comparison.

Optional-component length sums edges in a connected off-route region, including its attachments. Optional depth is measured separately as shortest weighted distance from solution attachments to off-route nodes. Dead-end depth is restricted to off-route graph leaves. These measures prevent aggregate network size from being presented as individual branch depth.

### Collision and diagnostics

The organic tracer still performs bounded swept movement, stops at the last legal point, permits same-touch redirection, and appends only accepted ink. It now receives the contour-clearance geometry query rather than an individual-tube shrink test. Diagnostics expose passage distance, wall distance, required footprint, contour tolerance, and straight-passage usable center width at the authoritative position. The diagnostic SVG shows visible walls, actual legal center samples, formerly rejected pocket positions, and a reserved pencil footprint; it adds no ordinary gameplay overlay.

At a 346.8-pixel SVG, the 0.16-unit nominal corridor is about 23.9 CSS pixels wide. Straight-passage center travel after tolerance is 0.0782 units, about 11.7 CSS pixels. At the 276.4-pixel SVG used at 320×700, those figures are about 19.1 and 9.3 pixels. The unchanged reserved footprint is conservative. These are browser-scale calculations, not physical comfort measurements.

## C — Visual-first iterations

Actual production wall geometry for seeds 0–19 was rendered and inspected before the full audit:

1. `ORGANIC_CIRCLE_PHASE4D_CANDIDATE1.svg`: the first three-valent candidate had many short perimeter teeth and too obvious a scaffold. It was rejected as the final design despite passing a small generation sample.
2. A denser initial scaffold variant failed clearance on all initial trial seeds; it was not published. A larger-spacing variant then lacked suitable continuation-based portals. Radial portals, actual bend construction, and different boundary sampling resolved those specific constraints.
3. `ORGANIC_CIRCLE_PHASE4D_CANDIDATE2.svg`: continuous curved bends and a single loop produced a more legible maze; subsequent substantial-branch, endpoint, rim-clearance, and determinism checks produced the final version.
4. `ORGANIC_CIRCLE_PHASE4D_BEFORE.svg` preserves the exact starting commit's seeds 0–19; `ORGANIC_CIRCLE_PHASE4D_AFTER.svg` contains the final version of those seeds.

The browser comparison showed fewer small islands, clear forks, and longer continuous bends. The earlier sample resembles interlocking cavities; the revised sample presents distinct passage choices. The single island can still have a recognizable hexagonal outline. The hidden scaffold also limits regional geometry variety; this is a remaining design weakness, not evidence of final player acceptance. A separate replay of seeds 0–19 found 20 distinct internal graph edge sets as well as 20 distinct geometry fingerprints, so variation is not limited to rotation or curve styling in that inspected sample.

The first expanded pilot exposed insufficient rim clearance at seed 9. That led to shortened near-rim dead-end tips and hard production offset-clearance rejection. A later audit stopped at seed 110 because a 112-resolution four-connected complement raster reported an extra one-pixel island. At 224 resolution it disappeared. The region metric now uses eight-connected complement regions and 224 resolution, retrying at 448 where needed; exact contour and tracer safety checks were retained. The initial failed metric result and seed-specific diagnostic remain in the development evidence. Interrupted partial runs are not counted as 500 completed samples.

An initial browser seed fingerprint differed from Node while the app was under active revision. Integer scaffold identities and a fresh browser origin were then used; seed 0 matched fingerprint `8e279056` in both. The observation alone cannot distinguish cached mixed assets from floating-point deduplication as the original cause. The release cache is advanced, and published assets are checked separately.

## D — Deterministic audit

The final audit uses the actual registered public Circle generator for seeds 0–499. `scripts/audit-organic-circle-phase4d.mjs` checks topology and geometry, replays **every internal edge forward and backward** through the authoritative tracer, probes every sampled edge at both 0.02-unit normal offsets, measures all wall-contour midpoint errors, then replays the legal solution and adversarial collision/redirection/perimeter probes. A failure stops the audit rather than being skipped.

**Completed outcome: 500 valid samples / 500 seeds, 500 unique geometry fingerprints, zero invalid samples, zero skipped samples.** All 500 public-registry adapters, connected graphs, complete legal route replays, curved-wall stops, same-touch redirections, and unauthorized-perimeter probes passed. Every one of the 42 internal edges was replayed both directions in every maze: 42,000 directed edge replays. There were 1,031,960 successful off-center samples. No premature completion, repeated-blocked ink duplicate, or wall-crossing probe was accepted.

Every sample had one cycle and exactly one enclosed wall region; none had a tiny enclosed region. All final region evaluations completed at 224 resolution without needing the 448 fallback. All contour segments were checked at their midpoint; maximum error was 0.004 world units (exact value 0.0039023, below the 0.004 limit). Minimum measured centerline-to-wall clearance was 0.0666382; minimum junction angle was 117.14 degrees. The guaranteed straight usable center width was 0.0782 world units. The terminal exit and zero exit-gated-region rule were retained.

| Measure | Minimum | P10 | Median | Mean | P90 | P95 | Maximum |
|---|---:|---:|---:|---:|---:|---:|---:|
| Solution length (world units) | 3.384 | 3.421 | 4.217 | 4.310 | 5.248 | 5.619 | 6.811 |
| Substantial decisions | 4.000 | 4.000 | 4.000 | 4.466 | 5.000 | 6.000 | 7.000 |
| All active junctions | 4.000 | 5.000 | 6.000 | 6.226 | 7.000 | 8.000 | 8.000 |
| Optional components | 3.000 | 3.000 | 4.000 | 3.918 | 5.000 | 6.000 | 6.000 |
| Largest optional component length | 0.824 | 1.442 | 2.458 | 2.455 | 3.537 | 3.882 | 4.479 |
| Largest optional depth | 0.620 | 0.848 | 1.599 | 1.632 | 2.438 | 2.844 | 3.660 |
| Largest dead-end depth | 0.619 | 0.834 | 1.460 | 1.608 | 2.438 | 2.844 | 3.660 |
| Dead ends | 4.000 | 5.000 | 6.000 | 6.226 | 7.000 | 8.000 | 8.000 |
| Legacy 112-raster coverage (%) | 49.635 | 50.152 | 50.436 | 50.445 | 50.731 | 50.802 | 51.045 |
| Legacy largest unused region (%) | 8.614 | 12.500 | 16.802 | 17.256 | 22.504 | 23.113 | 26.897 |
| Enclosed-region area (world units²) | 0.040 | 0.040 | 0.102 | 0.129 | 0.282 | 0.400 | 0.579 |
| Enclosed-region perimeter (raster units) | 0.890 | 0.906 | 1.930 | 2.460 | 5.136 | 7.201 | 10.390 |
| Enclosed-region compactness | 0.067 | 0.131 | 0.349 | 0.398 | 0.610 | 0.616 | 0.645 |
| Generation duration (ms) | 64.159 | 84.865 | 164.318 | 209.151 | 388.089 | 497.837 | 860.221 |
| Candidate attempts | 1.000 | 1.000 | 2.000 | 3.070 | 6.000 | 9.000 | 15.000 |

The raw route-junction mean is 4.900; the stricter substantial-decision mean is 4.466. Phase 4C's 6.750 mean used the raw-junction definition, so it is not evidence that substantial choices decreased by that amount. Raw choices did decrease while the route became longer and corridor readability improved. Branch-depth averages did not improve: the largest optional depth fell from 1.776 to 1.632 units, and largest dead-end depth from 1.703 to 1.608. Aggregate optional-component length fell from 6.934 to 2.455 because most loops were removed. This pass improves clarity, clearance and journey length; it does not claim every complexity metric increased.

Mean quadrant passage coverages were 50.313%, 50.621%, 50.626%, 50.220%. The overall legacy coverage comparison is 55.672% → 50.445%, with the legacy largest-unused-region mean 20.186% → 17.256%. Both use the previous 112-resolution, four-connected-complement method for comparability. Coarse complement connectivity can split thin near-rim wall regions, so the enclosed-region analysis also uses the finer method below. The production generator does not maximize or force the old 56% target.

Matched seeds 0–19, both measured at 224 resolution with eight-connected complement regions:

| Measure | Phase 4C | Phase 4D |
|---|---:|---:|
| Island count | 6.500 | 1.000 |
| Total island area | 0.321 | 0.086 |
| Total island perimeter | 10.903 | 1.716 |
| Largest unused region (%), eight-connected | 20.191 | 22.502 |

The historical sample contained 18 tiny raster islands in total; the matched revised sample had zero. Island compactness is `4πA/P²` using raster perimeter, so its absolute value has grid-direction bias; it is a descriptive comparison, not a collision tolerance.

334/500 final seeds needed retries (66.8%); mean attempts 3.07, maximum 15, within the 96-attempt bound. Rejected candidates: {'portal-or-route-quality': 1034, 'insufficient-safe-reconnections-0': 1}, 1,035 total. Phase 4C averaged 2.394 attempts, max 13, with 298 retried seeds. The retry count increased modestly, but each candidate is cheaper because global Delaunay search and repeated independent curve fitting are no longer needed.

Generation time fell from Phase 4C's 461.963 / 1167.599 / 2951.248 ms (mean/P95/max) to 209.151 / 497.837 / 860.221 ms. These are workstation results in Windows x64, Node v24.20.0. They are not iPhone timings.

### Additional performance observations

The separate 20-seed benchmark (`ORGANIC_CIRCLE_PHASE4D_PERFORMANCE.json`) measured serialization plus structured cloning at 9.886 ms mean (16.979 ms max), hydration at 4.965 ms mean (8.299 max), and SVG path preparation at 5.666 ms mean (16.132 max). A 10,000-point query batch per seed averaged 3.125 microseconds per collision query (worst seed mean 5.115 microseconds). The payload averaged 421,387 bytes. Rendering uses one combined corridor-wall path and two outer-boundary paths; corridor path text averaged 74,807 characters, with about 2,718 contour segments in the full audit. The 20-seed generation mean was 265.015 ms, reflecting a different sample and explicit garbage collection; the 500-seed audit is the primary generation benchmark.

Observed retained-heap deltas averaged about 0.84 MB with explicit GC, max 4.28 MB. These deltas include runtime allocation and replacement of previous sample objects; they are not a guaranteed per-maze allocation or a peak-memory measurement. Structured-clone measurements are Node measurements, not browser message-transfer measurements. The actual app's background worker launch, cancellation safeguards and responsive preparation state were exercised, but worker transfer latency and iPhone memory/performance remain unmeasured.

### Reproducible examples

| Seed | Fingerprint | Solution length | Substantial / raw decisions | Largest optional depth | Notes |
|---|---|---:|---|---:|---|
| 0 | `8e279056` | 4.269 | 4 / 7 | 2.027 | Browser-completed at all four sizes; clear small island |
| 9 | `f81f855a` | 4.801 | 4 / 4 | 1.417 | Previously exposed rim-clearance weakness; revised candidate passes |
| 110 | `97bba5c4` | 4.046 | 4 / 6 | 1.421 | Coarse raster diagnosis; final geometry passes at 224 |
| 271 | `d418b511` | 5.410 | 4 / 4 | 1.414 | Longer cross-circle solution |
| 499 | `00f97c4b` | 3.419 | 5 / 5 | 1.619 | Opposite-side journey with five substantial choices |

Data: `ORGANIC_CIRCLE_PHASE4D_FINAL.json` contains all 500 seed records. `PILOT`, `SEED110`, and candidate contact-sheet files preserve earlier development observations and must not be substituted for the final sample set.


## E — Integration and browser inspection

Public selection remains Home → Free Play → Shaped Mazes → Choose a Shape → Circle. It launches through the module Worker with an unobtrusive Preparing state. Circle is still one public entry. The old masked-grid Circle remains available via its registry `fallbackGenerator`. Other shape generators, Classic generation, steering parameters and speed caps, and the Steering Pad CSS are unchanged.

The worker request wrapper is now separately testable. The offline dependency-closure test also found and corrected a pre-existing cache omission for `qa-view-state.js`. A canceled request terminates its worker and rejects with AbortError; later payloads cannot settle it or replace a newer maze. Errors and postMessage failures terminate safely. Hydration rebuilds the exact collision index from the received serialized geometry. Normal input remains suspended during generation or Settings/QA navigation.

### Observed browser behavior

- Public Circle launched without QA, displayed the Preparing state, and used organic walls.
- Restart preserved its wall-path string exactly; New changed it while keeping Circle.
- Back returned to shape selection. Castle still launched with the established grid geometry. A Surprise Me trial launched Diamond.
- A native browser drag on the Steering Pad produced accepted ink.
- Both Camp at Dusk and Traveler's Map remained readable.
- Normal Circle gameplay had no QA control and no document overflow at the four requested portrait sizes.

Actual normal-play DOM measurements (CSS pixels):

| Viewport | Maze panel: x, y, width, height | SVG: x, y, width, height | Steering Pad height | Toolbar y / height | Document |
|---|---|---|---:|---|---|
| 390×844 | 10, 156.16, 370.4, 370.4 | 21.8, 167.96, 346.8, 346.8 | 253.2 | 796 / 44 | 390×844 |
| 375×812 | 10, 151.28, 355.2, 355.2 | 21.8, 163.07, 331.6, 331.6 | 243.6 | 764 / 44 | 375×812 |
| 430×932 | 14, 183, 402.4, 402.4 | 25.8, 194.8, 378.8, 378.8 | 279.6 | 884 / 44 | 430×932 |
| 320×700 | 10, 127.2, 300, 300 | 21.8, 139, 276.4, 276.4 | 210 | 652 / 44 | 320×700 |

The seed-0 maze was also completed in the actual browser using its existing keyboard control and a reproducible 132-key plan. This tests the real game completion transition, not mobile touch comfort. The timer froze at completion and remained unchanged during inspection. The panel and SVG had **exactly equal measured rectangles** before and after completion at 390×844, 375×812, 430×932, and 320×700; the app's measured completion-layout flag was true in each case. The compact completion card was 128 pixels high. The completed ink stayed visible through the outward exit.

The long QA prototype header caused its existing narrow 320×700 layout to bring the pad about 10.7 pixels over the lower paper edge. Normal public Circle at the same size had a 9.8-pixel gap and no overlap. The production header and pad were not redesigned in this pass. This QA-context limitation is recorded rather than concealed by a pad resize.

No physical iPhone testing or subjective player acceptance is claimed.

## F — Release and validation

The release validation passed `npm run check` (176 tests, zero failures or skips) and `git diff --check`, plus the complete 500-seed audit. New tests cover actual all-edge off-center and reverse traversal, junction footprint relief, region measurements without maze mutation, glancing and high-speed collision, worker cancellation and stale messages, worker error handling, and actual Steering-controller traversal through the entire curved solution with immediate completion stop. The offline module-closure test covers the complete gameplay and worker import graph. Earlier topology assertions requiring seven loops and 46 nodes were replaced with the stronger bounded-degree, one-cycle, clearance, and substantial-decision invariants appropriate to the redesign.

The unchanged Classic tests include terminal exits across 500 seeds per difficulty and legal exit-crossing completion across 100 seeds per difficulty. The existing shaped registry, fallback, geometry, navigation, themes, PWA, and shared steering regressions remain in the suite.

Source changes are limited to Organic Circle geometry and diagnostics, worker request management, truthful Circle selection copy, offline caching/build identifiers, audit/visualization tooling, and tests. No Classic or masked-grid generator source was edited. No theme artwork or Steering Pad CSS was edited. Historical Organic Circle audit reports and assets were preserved.

Measured performance and seed-level results are retained in the adjacent JSON files. Commit and deployment confirmation are reported with the release. This document does not represent formal iPhone acceptance.

### Files changed

| Area | Files |
|---|---|
| Organic backend | `src/organic-maze.js`, `src/organic-tracing.js`, new `src/organic-quality.js` |
| Worker lifecycle | new `src/organic-generation-client.js`; `src/game.js` imports the tested request wrapper |
| Public integration | `src/game.js` Circle description; `index.html` seeded-QA description |
| Release/offline | `src/build-info.js`, `service-worker.js`, `package.json` |
| Regression tests | `test/organic-maze.test.js`, new `test/organic-quality.test.js`, `test/pwa.test.js`, `test/home-art-direction.test.js`, `test/inline-completion.test.js`, `test/ui.test.js` |
| Audit tools | new `scripts/audit-organic-circle-phase4d.mjs`, `scripts/inspect-organic-clearance.mjs`, `scripts/benchmark-organic-circle.mjs`; updated `scripts/render-organic-circle-contact-sheet.mjs` |
| Durable data | this report; `ORGANIC_CIRCLE_PHASE4D_FINAL.json`, `CLEARANCE.json`, `PERFORMANCE.json`, `PILOT.json`, `SEED110.json`, `BROWSER_KEYS.json` (all with the `ORGANIC_CIRCLE_PHASE4D_` filename prefix) |
| Visual evidence | `docs/assets/ORGANIC_CIRCLE_PHASE4D_` before/after, two candidate, clearance, and seed-110 diagnosis SVGs |

Reproduction commands: `node scripts/audit-organic-circle-phase4d.mjs --label=final`; `node scripts/inspect-organic-clearance.mjs`; `node --expose-gc scripts/benchmark-organic-circle.mjs`; `node scripts/render-organic-circle-contact-sheet.mjs --output=docs/assets/ORGANIC_CIRCLE_PHASE4D_AFTER.svg`.


## G — Recommendation

**READY FOR INFORMAL USER REVIEW.** The completed 500-seed audit, expanded collision checks, actual mobile-sized browser completion, and full regression suite pass. Visual review supports an informal user evaluation of the revised corridor language. Remaining questions are actual steering comfort, repeated-layout recognition, the small regular island, and generation latency on iPhone. Do not begin Organic Heart until the user considers Circle's maze-quality foundation convincing.
