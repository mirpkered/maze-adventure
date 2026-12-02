# Circle Phase 5B — Density and Movement Refinement

**Status:** six-band polar Circle selected for informal development playtesting. This report records workstation and browser evidence; it does not claim player acceptance or physical iPhone validation.

## Summary

The Phase 5 Circle used five annular bands and left a substantial unused outer annulus. The selected six-band profile extends the same readable polar maze structure into that space while retaining the previous minimum legal pencil-center width. Seven- and eight-band experiments were rejected because their narrower rings leave less usable clearance than the accepted Phase 5 baseline.

The movement investigation found a frame-rate-sensitive mismatch in permanent ink sampling. At Circle's 0.42 world-unit/s cap, a 120 Hz frame moves 0.0035 world units, below the old 0.004 append threshold. The pencil's authoritative position advanced every frame while permanent ink commonly appended every second frame. Reducing the ink-only sampling distance to 0.0025 makes the stored trail follow every accepted 120 Hz frame in the deterministic benchmark. The controller, movement integration, wall sweep, collision response, and completion rule are unchanged. This is a confirmed trail-sampling issue and a plausible contributor to the reported visual jerk; desktop evidence cannot establish the full physical sensation.

## Profile comparison

The four contact sheets in [`docs/assets`](assets/) render seeds 0–19 with a common viewBox and wall styling. A and B received 100-seed generator-plus-tracer comparisons. C and D received visual previews only; their geometry was rejected before full generation audits because the legal center corridor is below the old minimum.

![Phase 5 five-band baseline, seeds 0–19](assets/circle-density-phase5Baseline-seeds-0-19.svg)

![Selected six-band profile, seeds 0–19](assets/circle-density-sixBandBalanced-seeds-0-19.svg)

| Profile | Bands | Regions | Minimum legal center width | Approx. at 390 px | Approx. at 320 px | Initial result |
|---|---:|---:|---:|---:|---:|---|
| Phase 5 baseline | 5 | 61 | 0.06054 world | 9.05 CSS px | 7.21 CSS px | Retained as comparison/fallback configuration |
| Six-band balanced | 6 | 85 | 0.06054 world | 9.05 CSS px | 7.21 CSS px | Selected; same minimum passage spacing as baseline |
| Seven-band experimental | 7 | 109 | 0.03911 world | 5.85 CSS px | 4.66 CSS px | Rejected: below Phase 5 legal-width floor |
| Eight-band experimental | 8 | 133 | 0.02304 world | 3.44 CSS px | 2.74 CSS px | Rejected: substantially below the clearance floor |

The selected profile uses radii `[0.17, 0.32, 0.47, 0.62, 0.77, 0.92, 1.07]` and sector counts `[6, 6, 12, 12, 24, 24]`. It adds 24 outer regions and preserves 0.15-unit radial band spacing. Its outer boundary uses more of the existing SVG area; the SVG/panel scale is unchanged. The finish extension was shortened to 0.06 world units so the finish remains within the fixed viewBox.

The visual contact sheet and a local browser render showed the six-band maze as fuller than the five-band baseline while retaining distinct arc corridors and radial dividers. Seven/eight-band samples look more crowded and do not satisfy the pencil-footprint clearance. This is an engineering visual review, not a usability claim.

### Initial 100-seed comparison

Source data: [`CIRCLE_PHASE5B_PROFILE_COMPARISON.json`](CIRCLE_PHASE5B_PROFILE_COMPARISON.json). Durations are Node workstation observations and vary with load.

| Metric | Five-band baseline | Six-band selected |
|---|---:|---:|
| Samples / unique layouts | 100 / 100 | 100 / 100 |
| Generation ms, mean / median / P95 / max | 194.8 / 160.9 / 357.9 / 792.0 | 302.6 / 234.7 / 598.6 / 962.6 |
| Candidate attempts, mean / median / max | 11.44 / 10 / 27 | 10.74 / 9 / 27 |
| Solution length, mean | 4.618 | 5.913 |
| Meaningful decisions, mean | 10.43 | 12.46 |
| Solution transitions, mean | 18.70 | 25.60 |
| Optional branches, mean | 13.21 | 16.79 |
| Largest optional branch depth, mean | 1.131 | 1.494 |
| Dead ends, mean | 19.53 | 25.98 |
| Wall contour segments, mean | 1,274.4 | 1,485.4 |
| Samples passing production generator and tracer | 100/100 | 100/100 |

This gives a fuller route and additional alternatives without narrowing the accepted minimum passage. The preliminary generation mean rises by about 55% and P95 by about 67% in this 100-sample workstation comparison; both profiles remain bounded and the production path uses its existing worker. Final 500-sample timings are reported in the dedicated audit JSON below.

## Movement and trail sampling

### Inspected pipeline

Pointer events (including `getCoalescedEvents()` where available) update the current screen-space joystick displacement. The `requestAnimationFrame` loop converts the current displacement to a time-based world delta with the existing 50 ms step cap. The shared organic tracer sweeps that delta through its local wall index, clips at the last legal point on collision, and appends only accepted positions. The SVG marker follows the authoritative endpoint. Permanent ink is stored by the tracer's distance-threshold sampler and then appended to bounded SVG path chunks. Circle has no following camera transform. The inspected path does not round world coordinates before collision or tracing.

The new profile does not change the steering origin, controller response, 0.42 world-unit/s Circle cap, route movement, collision substeps, hard stops, release behavior, or exit logic. Only the minimum spacing used to record accepted ink points changes from 0.004 to 0.0025 world units.

### Deterministic movement benchmark

Source data: [`CIRCLE_PHASE5B_MOVEMENT_BENCHMARK.json`](CIRCLE_PHASE5B_MOVEMENT_BENCHMARK.json). This simulation uses the production `createSteeringController` and Circle tracer at seed 41, in an open center segment, at full deflection. It does not measure browser SVG scheduling or iPhone Safari.

| Simulated cadence | Old/new accepted distance | Ink points old → new | Median ink segment at 390 px old → new |
|---|---:|---:|---:|
| 30 Hz | 0.098 / 0.098 world | 22 → 22 | 0.698 / 0.698 CSS px |
| 60 Hz | 0.091 / 0.091 world | 14 → 27 | 1.046 / 0.523 CSS px |
| 120 Hz | 0.091 / 0.091 world | 14 → 27 | 1.046 / 0.523 CSS px |
| Irregular intervals with 70 ms stall capped to 50 ms | 0.099792 / 0.099792 world | 17 → 25 | 0.785 / 0.534 CSS px |

The pencil endpoints and accepted distances are identical between old and new ink sampling. Requested and accepted movement remain authoritative and identical in these unblocked runs. On the 120 Hz case, the old threshold recorded 14 points over 26 movement frames; the new threshold recorded all 27 points including the initial point. This is consistent with the threshold being larger than a full-speed 120 Hz frame delta (`0.42 / 120 = 0.0035`). Tracer median timing in this short replay remained below 0.04 ms per frame for both thresholds; no collision geometry was changed.

The benchmark supports a specific cause of sparse/uneven permanent-ink sampling at high refresh rates. It does not prove the pointer samples or iPhone paint cadence are the remaining source of physical jerkiness. No smoothing, interpolation across walls, inertia, camera easing, or altered movement was introduced.

## Historical audit preservation and final audit

The Phase 5 historical baseline remains in [`CIRCLE_PHASE5_500_SEED_AUDIT.json`](CIRCLE_PHASE5_500_SEED_AUDIT.json), unchanged. The Phase 5B full 500-seed result is stored separately in [`CIRCLE_PHASE5B_500_SEED_AUDIT.json`](CIRCLE_PHASE5B_500_SEED_AUDIT.json) and uses the production Circle registry generator, production tracer adapter, legal solution replay, all reciprocal graph passages in both directions, an off-center passage, collision/redirection, append-only backtracking, and unauthorized entrance-boundary rejection. See that JSON for every seed, failures, route clearance, timings, and attempt counts.

The final rerun was performed after replacing repeated per-edge linear searches in endpoint scoring with a prebuilt edge index. The edge-lookup optimization preserved all 30 independently compared seed fingerprints; it did not change scoring, routes, geometry, or seeded output.

| Final six-band measure | Seeds 0–499 |
|---|---:|
| Valid / failed | 500 / 0 |
| Unique fingerprints | 500 |
| Regions / internal passages / cycle rank | 85 / 86 / 2 |
| Generation attempts, mean / median / P95 / max | 10.75 / 10 / 21 / 28 |
| Generation time, mean / median / P95 / max | 353.8 / 280.7 / 741.2 / 2,160.0 ms |
| Solution length, mean / median / P95 / max | 5.800 / 5.670 / 7.614 / 10.018 world units |
| Solution transitions, mean / median / P95 / max | 24.95 / 24 / 33 / 43 |
| Meaningful decisions, mean / median / min / max | 12.32 / 12 / 10 / 18 |
| Solution junctions, mean / median / min / max | 14.62 / 14 / 10 / 22 |
| Optional branches, mean / median / P95 / max | 16.46 / 16 / 21 / 25 |
| Largest branch length, mean / median / P95 / max | 3.745 / 3.591 / 6.416 / 8.680 world units |
| Largest branch depth, mean / median / P95 / max | 1.551 / 1.499 / 2.539 / 3.666 world units |
| Dead ends, mean / median / P95 / max | 25.92 / 26 / 30 / 34 |
| Ring transitions, mean / median / min / max | 12.29 / 12 / 4 / 24 |
| Minimum route clearance margin, min / mean | 0.01682 / 0.01705 world units |
| Wall contour segments, mean / P95 / max | 1,477 / 1,645 / 1,818 |
| Tracer solution segment time, median / P95 / max | 0.038 / 0.157 / 13.637 ms |
| Closed-wall sweep time, median / P95 / max | 0.111 / 0.323 / 4.514 ms |

Against the preserved Phase 5 500-seed baseline (61 regions, 62 passages, mean solution 4.598 units, 10.38 decisions, 13.24 optional branches, 19.35 dead ends; generation 190.7 ms mean / 406.7 ms P95 / 955.9 ms max), the six-band profile produces longer routes and more decisions/branches while holding the same 0.06054-world minimum legal center width. Its final measured generation mean/P95/max are higher at 353.8/741.2/2,160.0 ms. The worker remains in place, so this does not block input or rendering on the main thread, but the worst workstation sample took 2.16 s. Browser/phone worker latency may differ. The optimization reduces repeated edge lookups without changing any seed output; these timing measurements alone do not establish how much improvement that optimization contributed because workstation timings varied substantially between runs.

## Browser review

The local app was visually inspected in Chromium in both Traveler's Map and Camp at Dusk. The Circle silhouettes, openings, Steering Pad, and controls remained legible. At 390×844, the six-band maze panel and SVG were 370.4 px and 346.8 px square, the pad was 253.2 px tall, and the panel-to-pad gap was 11.24 px. The 320×700 page had no document overflow; its SVG was 276.4 px square and the pad 210 px tall. On that constrained viewport the outer paper panel overlaps the pad border by 5.9 px, while the SVG maze itself ends 5.9 px before the pad starts. This is a constrained-layout observation, not a new layout change; the SVG remains fully visible.

Actual DOM bounds (`getBoundingClientRect`) and document scroll sizes:

| Viewport | Maze panel | Maze SVG | Pad | Panel-to-pad gap | Document size |
|---|---:|---:|---:|---:|---:|
| 390×844 | 370.4×370.4 | 346.8×346.8 | 370.4×253.2 | 11.24 px | 390×844 |
| 375×812 | 355.2×355.2 | 331.6×331.6 | 355.2×243.6 | 7.62 px | 375×812 |
| 430×932 | 402.4×402.4 | 378.8×378.8 | 402.4×279.6 | 14.00 px | 430×932 |
| 320×700 | 300×300 | 276.4×276.4 | 300×210 | −5.90 px (panel border overlap) | 320×700 |

The six-band maze occupies the same SVG/panel allocation as Phase 5 and extends the circular maze geometry into more of that SVG. A browser drag on the local game produced accepted movement and ink, but mouse/desktop touch emulation does not establish physical finger feel. No formal iPhone validation was performed.

## Files and behavior preserved

- Public Circle remains a single Free Play shape and Surprise Me entry.
- The former masked-grid Circle remains its registered fallback.
- The Phase 4D organic comparison remains separate from public Circle.
- Classic maze speeds and movement are untouched.
- Existing wall geometry, collision footprint, steering parameters, exit crossing, permanent-ink semantics (append-only), and completion behavior remain in force.

The only intentional ink behavior change is denser sampling of already accepted movement. It does not remove or rewrite historical ink, and all ink points are still constrained by the same authoritative geometry.

## Limitations and next review

- No physical iPhone was tested during this pass.
- Browser review cannot establish perceived steering comfort or Safari frame pacing.
- The 500-seed audit is a workstation benchmark; generation latency on iPhone remains unknown.
- The selected profile preserves the previous minimum legal center width, which is only about 7.2 CSS px in the narrow 320 px measurement. That is unchanged geometric clearance, not proof of comfort.
- The six-band density increases generation and wall-contour work relative to the five-band profile; review worker response time on device during ordinary playtesting.

**Recommendation:** the six-band profile and ink-sampling refinement are suitable for informal player review only if the 500-seed audit, full test suite, browser check, and deployment validation pass. Do not begin Organic Heart until Circle is reviewed again.
