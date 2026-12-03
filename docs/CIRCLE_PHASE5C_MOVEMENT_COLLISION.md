# Circle Phase 5C — Movement and Collision Investigation

Date: 2026-12-03

Baseline: `ce7922afddb94a41b5d08955bb72e1afdfcc151e` / Phase 5B build `2026.12.02-circle-phase5b-density-movement-1`

Status: implementation and automated audit complete; deployment status is reported with the release commit.

## Scope

This pass investigates Circle's reported apparent invisible walls and jerky movement independently. It preserves the released six-band polar generator, public geometry, topology, seed fingerprints, steering settings and Circle speed. Classic and the other eight shaped mazes retain their existing tracers and speeds.

## Phase 5B movement baseline

The public Circle has a polar-sector graph rendered as analytic SVG arcs and radial lines. Its closed SVG wall paths and sampled collision segments are derived from the same graph. The production tracer subdivides a requested movement, checks each candidate against an indexed set of sampled wall segments, and binary-searches the last legal position after contact. Ink sampling is separate and append-only; the 256-point SVG path chunk implementation is incremental.

The historical per-side exclusion value was `0.04473` world units:

| Component | Phase 5B value |
| --- | ---: |
| Marker fill radius | 0.0238 world units |
| Permanent-ink radius | 0.0131 world units |
| One global wall half-width | 0.00783 world units |
| Summed exclusion | 0.04473 world units |

This added the marker and ink radii even though the ink radius is inside the marker's outer envelope. It also applied one global wall half-width to every wall. The actual marker includes a 3 SVG-unit stroke around its 4.1 SVG-unit radius; internal walls are 2.15 SVG units wide and the outer rim is 2.8 SVG units wide.

## Verified correction

The marker's actual outer radius is `4.1 + 3/2 = 5.6` SVG units, or `0.03248` world units. The largest ink radius is `4.5/2 = 2.25` SVG units, or `0.01305` world units. The ink is contained by the marker envelope, so the required moving footprint is `max(markerOuterRadius, inkRadius)`, not their sum.

Collision segments now carry stable wall identity, wall type, rendered stroke half-width, and geometry approximation margin. Legal-center queries compare against the closest rendered wall surface using that particular wall's width. The internal stroke half-width is about `0.006235` world units; the outer rim half-width is `0.00812`. Arc segments carry their own chord sagitta bound based on their actual angular subdivision. Path rounding and numeric margins are also retained.

The exported global `requiredWallClearance` remains a conservative diagnostic/generation bound using the largest wall stroke and maximum arc error. The point legality check uses each candidate wall's own stroke and its own curve margin. The minimum corridor's actual internal-wall center allowance is approximately `0.03872` world units per side, subject to its segment's tiny path/numeric margin. At the 390×844 reference SVG size (346.8 CSS px), the corresponding radial-passage center travel range is approximately 10.85 CSS px, versus about 9.05 px from the previous global sum. At the 320px-wide reference layout it is approximately 8.65px versus 7.21px. These are geometric calculations, not claims of physical comfort.

The collision index still uses the existing spatial bins. Its segment records now preserve per-wall metadata through serialization and worker hydration. A slow independent test oracle parses the actual SVG line and arc commands, uses their rendered stroke widths, and computes exact swept segment-to-line/arc distance plus marker radius. Separate exhaustive point-to-segment scans check indexed distances.

## Root-cause classification

The prior audit found a verified over-restriction: the tracer rejected moves that cleared the actual SVG wall and marker. In the saved 20-seed Phase 5B comparison, 27 of 320 swept movement probes were false-positive rejections (8.438%); the independent oracle found no false-negative wall crossings. The final 500-seed comparison found 12 conservative rejections in 7,999 probes (0.15%) and no false-negative wall crossings. Each remaining case was within `0.000084` world units of exact tangency, at most `0.013` CSS px at the 390px reference scale. This supports an unnecessary-clearance cause for some reported barriers; it does not establish that every physical report had the same cause.

The final 500-seed audit sampled 6,000 spatial-index queries. Indexed distances agreed with an exhaustive scan to at most `2.8e-17` world units. Compared with the independent analytic SVG centerline, median difference was `0.0000125`, P95 `0.0000405`, and maximum `0.0000422` world units (about `0.0063` CSS px). An early audit summary mistakenly compared the indexed centerline distance against a helper that selected the nearest rendered *stroke surface*, which can be a different neighboring wall. The helper was corrected to compare centerline with centerline before producing the final report; this was a diagnostic metric error, not a production collision defect. Final measurements show no missing wall candidate or material renderer/index mismatch.

The current comparison still treats subpixel-conservative contacts as raw false positives rather than waiving them. Their exact margins and wall identities are in the final seeded report. The remaining conservatism retains protection against chord and SVG path approximation error.

### Jerky movement

No physical-device frame trace or video was available, and the local environment has no browser automation surface. Therefore the reported iPhone jerkiness does not have a confirmed root cause in this pass. Code inspection found that Circle uses the shared time-based Steering controller and RAF cadence, a Circle-specific swept polar tracer, and the same immediate stop semantics as other controls. Movement is integrated at the authoritative position each frame; the player marker is rendered at that position without extrapolation. Ink appends only accepted samples above the `0.0025` world-unit threshold, and rendering uses bounded 256-point path chunks.

The old 120Hz maximum-speed displacement was `0.0035` world units per frame, exceeding the ink threshold. Thus the earlier every-other-frame sampling hypothesis no longer applies at maximum deflection. The shared Steering controller and RAF integration give identical `0.084` world units over 200ms at 30, 60, 90 and 120 Hz in the Node controller/tracer simulation. A simulated 70ms interval is intentionally capped to 50ms, producing `0.0756` rather than `0.084` world units over that test window; the controller does not add catch-up movement afterward. Node cadence and buffer measurements exclude browser paint, WebKit scheduling, and iPhone hardware.

## Collision and gesture diagnostics

Blocked Circle movement now includes wall ID/type, center distance, surface gap, required center clearance, accepted contact point, first rejected point and rejected distance. QA's bounded 300-sample local-only Circle capture records elapsed/frame timing, finger displacement, speed demand, requested and accepted vectors, authoritative position, processing time and collision identity. It is not uploaded and has no normal-play collection. The capture can be exported in the existing QA diagnostic report. No user agent or unnecessary device identifier is included.

## Results

The production-path audit sampled seeds 0–499: 500/500 valid and unique, zero failures, all fingerprints matching Phase 5B. It parsed 52,000 rendered wall paths and checked 738,575 collision segments. It replayed 500 solutions with exactly one completion at the designated outward crossing, 500 backtracks, and all 86,000 directed open-passage traversals (172 per maze). Every maze had a terminal exit and zero exit-gated regions. The audit observed no unauthorized entrance crossing, post-completion movement, discontinuous ink or repeated-block ink duplication.

| Metric | Phase 5B reference | Phase 5C final |
| --- | ---: | ---: |
| Seeds valid | 500/500 | 500/500 |
| Fingerprints unchanged | — | 500/500 |
| Median generation time | 280.685 ms | 274.481 ms |
| P95 generation time | 741.242 ms | 698.324 ms |
| Maximum generation time | 2,160.018 ms | 1,156.907 ms |
| Mean attempts | 10.75 | 10.75 |
| P95 / maximum attempts | 21 / 28 | 21 / 28 |
| Independent movement comparisons | 320 | 7,999 |
| False-positive rejects | 27 (8.438%) | 12 (0.150%) |
| False-negative accepts through visible walls | 0 | 0 |
| Directed open passages replayed | — | 86,000 |

Generation attempts did not change; neither did the maze graph, endpoints, or generated SVG wall paths. Workstation duration varies and does not establish a mobile-device speedup.

At the 390×844 reference layout, the nominal radial passage is approximately 22.42 CSS px wide. The old estimated legal marker-center travel range was about 9.05px. With the marker envelope and actual internal-wall width, the range is about 10.85px. At the 320px-wide reference maze size, the corresponding estimates are 7.21px and 8.65px. These are geometry calculations rather than browser DOM measurements.

Circle's maximum remains `0.42` world units/sec, equivalent to about `62.8` CSS px/sec at the 390px reference. Classic caps calculate to Easy `75.2`, Medium `61.0`, Hard `50.9` and Expert `45.8` CSS px/sec. Circle speed was not changed.

At simulated 120Hz open-center movement, controller/tracer processing measured median `0.0186ms`, P95 `0.0497ms`, P99 `0.0726ms`, max `1.1011ms`; collision-query time measured median `0.0151ms`, P95 `0.0298ms`, P99 `0.0355ms`, max `0.0466ms`. The 30/60/90Hz and irregular cadence runs produced the same 200ms travel distance. These workstation measurements do not include game DOM updates or paint.

Incremental ink-buffer-only measurements covered 100, 1,000, 5,000, 10,000 and 30,000 points (1, 4, 20, 40 and 118 path chunks). At 30,000 points, median append time was about `0.0004ms`; the one-run maximum was `7.495ms`, potentially affected by runtime/GC scheduling. Actual SVG DOM mutation and rasterization were not measured.

`npm run check` passed all 195 tests (including Classic, eight other Shaped Mazes, exit-crossing semantics, generator quality and existing UI/PWA tests). `git diff --check` passed. The dedicated collision and QA-report suites passed 26/26 before the final full run. Browser interaction was unavailable: CUA reported that local browser access is unavailable, and no browser automation package or installed browser executable was present. No browser visual inspection is claimed.

Final seeded audit: `CIRCLE_PHASE5C_500_SEED_AUDIT.json`.

Phase 5B baseline preserved: `CIRCLE_PHASE5C_PHASE5B_BASELINE_COLLISION_AUDIT.json`.

Workstation cadence/ink benchmark: `CIRCLE_PHASE5C_MOVEMENT_BENCHMARK.json`.

## Limitations

- Desktop/mobile viewport emulation is not available in this session; no visual browser inspection is claimed.
- Node timing is not mobile/WebKit timing.
- The audit's movement probes are deterministic geometric samples, not a substitute for a human steering session.
- No physical iPhone acceptance is claimed or requested.
