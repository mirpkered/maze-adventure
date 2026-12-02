# Circle Phase 5 — Polar Maze Baseline

**Status:** development baseline; public Circle uses the polar maze. Phase 4D remains available in the QA comparison tool and the original masked-grid Circle remains the registry fallback.

## Baseline feedback

The player reported that Phase 4D Circle worked, but felt “very jerky” and did not match the intended circular-maze design. The supplied images showed the irregular tube-network/cavity appearance. This report records the engineering findings and desktop/browser evidence for the replacement; it does not claim physical iPhone acceptance or subjective approval of the polar build.

## Design direction

The supplied reference descriptions ask for a traditional branching circular maze: concentric curved wall runs, radial passages, clear openings, readable dead ends, and perimeter entrance and exit. Phase 4D instead builds an irregular network from curved passage tubes. That prototype is playable but its rounded cavities and less regular wall language do not resemble the requested circular maze.

Three approaches were considered:

1. **Polar cells:** annular sectors and an explicit center region. The topology is a graph; walls are the closed shared boundaries.
2. **Variable polar subdivision:** increase angular sectors with radius so arc lengths stay useful, and define parent-child links where an outer ring doubles its sector count.
3. **General curved planar graph:** a more flexible curved network, but it retains the geometry and readability risks seen in Phase 4D and adds complexity that Circle does not need.

The implementation uses the first two together. This is the smallest model that naturally produces the visual language in the supplied references, keeps passage widths predictable, and gives collision a direct relationship to actual maze walls. It is a real polar maze rather than a smoothed square maze. It is not a unicursal labyrinth: controlled graph cycles and off-route alternatives preserve branching choices.

The labyrinth reference with a central destination was treated as a future variation only. This release retains perimeter-to-perimeter play and the established outward exit-crossing rule.

## Topology and generation

The maze contains one central disc and five annular bands. The sector profile is `[6, 6, 12, 12, 24]`, for 61 total regions. The radii are `[0.17, 0.32, 0.47, 0.62, 0.77, 0.92]` world units. The outer circle is centered in the shared 400-unit SVG viewBox, whose world radius is 1.16.

Potential graph edges connect clockwise/counter-clockwise neighbors, the center to the first band, and adjacent bands. The doubled bands map each child sector to exactly one parent using its angular interval; no diagonal-only connections are generated. Seeded randomized Kruskal creates a spanning tree, followed by two bounded loop insertions that do not touch the outer ring. Thus the graph has 62 passages and cycle rank 2. The exit is a degree-one outer-ring region, so removing it leaves all 60 other regions connected.

The endpoint selector considers outer-ring start/exit pairs. A candidate needs a solution of at least 2.1 world units, at least three ring changes, at least three quadrants, angular separation of at least 1.05 radians, at least three meaningful solution decisions, a branch depth of at least 0.28 world units, and an outer-ring solution fraction no greater than 0.5. Candidates failing hard geometry/topology constraints are rejected before the quality score ranks eligible pairs. The generation search is deterministic and bounded to 28 topology attempts.

“Meaningful decision” counts a solution junction only when an alternative leads to at least two off-route regions or sufficient route depth; a forced bend is not counted. Optional branch measurements are graph components left after removing the solution route. They are useful indicators, though a loop chord between two route nodes does not appear as a separate off-route component.

## Wall, rendering, and collision model

Rendering and collision are created together from the same set of closed polar boundaries. A closed sector boundary is drawn as a radial line; a closed ring boundary is drawn as an SVG circular arc. A connected graph edge omits its shared wall segment. The exterior ring has 24 possible boundary spans; exactly the entrance and exit spans are omitted from rendered boundary walls. Only the exit span authorizes completion.

SVG arcs render analytically. Collision samples those same arcs at no more than 0.018 radians and indexes the resulting segments in 0.10-unit spatial bins. At the outer radius, the maximum arc-to-chord sagitta is about 0.000037 world units, roughly 0.006 CSS pixels at the 390×844 inspected layout. Radial walls use exact line segments. No separately authored collision contour or per-corridor shrink is used.

The minimum nominal corridor width is 0.15 world units. The combined pencil, ink, and visible half-wall footprint is 0.04473 world units on each side of a centerline. The resulting minimum legal centerline range is 0.06054 world units. This maps to approximately 9.1 CSS pixels at the 390×844 SVG scale and 7.2 CSS pixels at 320×700. The rendered nominal corridor width maps to about 22.4 and 17.8 CSS pixels respectively. These are geometric browser measurements, not a claim of physical comfort on every phone.

Movement remains continuous in world coordinates. It is not snapped between polar cells. The shared organic tracer sweeps the proposed segment in bounded substeps, checks the local wall index, and binary-searches the last legal point on collision. It retains permanent accepted ink, permits retracing, stops at a closed wall, and allows immediate same-gesture redirection. Completion requires the swept path to cross the declared outer exit span in the outward direction. The final stroke extends through a bounded 0.12-unit exit lane; all other exterior projections remain blocked.

The start begins 0.05 world units inside the boundary, aligned with its entrance sector. The finish is beyond the outer boundary by 0.12 world units. A legal-point validator also rejects movement farther down the finish lane.

## Steering and movement investigation

Classic speed caps, Steering Pad size, 10-pixel dead zone, 76-pixel full-speed deflection, 1.15 exponent, and 50-ms frame cap are unchanged. Circle retains the existing 0.42 world-units/second profile. At 60 Hz this is about 0.007 world units per maximum-speed frame, or approximately 1.05 CSS pixels at 390×844 and 0.83 pixels at 320×700. That is a calculation from the world transform, not observed iPhone frame pacing.

The input path is screen-space Steering Pad displacement → time-based controller delta → organic world-space tracer → local wall-index sweep → accepted position/ink → SVG player and trail updates. There is no camera transform in this mode and no position rounding in the collision path. The pointer origin is held constant for the gesture. Ordinary movement is not smoothed or delayed; release and recenter still stop immediately.

**Verified code-level contributor:** the previous Circle rendering path rebuilt the complete permanent SVG path on every movement update. Its string-generation cost grew with ink length. Organic rendering now appends only new points to bounded 256-point path chunks; completed chunks are never rebuilt. It also no longer constructs a `Set` over the full route on every organic render just to report visited count. The accepted point sequence is unchanged; chunks share the exact previous endpoint and do not introduce connectors.

**Additional avoidable work removed:** the tracer had been timing and counting every geometry query even in ordinary play, although only QA reports used those counters. That work is now opt-in, enabled for QA, and can be switched on/off during a session. Normal gameplay makes no timing calls or query-counter increments in the polar tracer. The wall checks themselves are identical.

The isolated Node workstation serialization benchmark replays 120 append frames at each synthetic ink length. At 1,000 points, full path-string rebuild P95 was 0.828 ms versus 0.008 ms for bounded append (105×). At 5,000 points it was 3.882 ms versus 0.018 ms (217×); at 30,000 points it was 13.578 ms versus 0.014 ms (998×). This measures string generation only: DOM updates, SVG rasterization, and browser frame scheduling are excluded. It confirms avoidable trail-length-dependent work was removed; it does not prove that work was the player's sole cause of jerky movement.

QA diagnostics also requested nearest-wall clearance over a 0.5-unit box on every trace snapshot. A 10,000-query workstation probe on seed 73 measured about 206 μs/query at that range and 32 μs/query with the new bounded 0.14-unit range (about 6.4× less). The QA report marks this distance as capped when no closer wall is found. This changes only a diagnostic measurement; the collision query still uses its exact local safety radius and was not weakened.

**Not established:** the player's “very jerky” report cannot be causally attributed to a single issue from desktop evidence. No Circle camera follow or coordinate-rounding discontinuity exists in the inspected code. The stale full-path serialization is a verified performance hotspot whose cost scaled with permanent ink length and has been removed; the unconditionally collected tracer metrics were also unnecessary work and are now QA-only. The authoritative tracer measured median/P95 0.042/0.152 ms for solution segments and 0.110/0.282 ms for adversarial wall sweeps on this workstation. These low percentiles make the wall-index sweep an unlikely steady-state bottleneck here, although the 15.84 ms maximum solution-segment sample shows an occasional workstation outlier. The audit does not tell whether that was garbage collection, OS scheduling, or another one-off source. QA retains bounded frame interval, processing, collision-query, ink-render, requested/accepted distance and speed metrics (300 samples) in local reports. Instrumented QA timings include diagnostics work and are not normal-play performance measurements. iPhone Safari touch sampling, rasterization, and frame pacing remain unmeasured.

## Visual comparison and examples

The contact sheets use the same viewBox and show 20 deterministic seeds each. Phase 4D has flowing but irregular cavity outlines. Phase 5 has a recognizable circular maze silhouette with concentric arc segments and radial connections, closer to the supplied traditional-circle references.

![Phase 4D organic comparison, seeds 0–19](assets/CIRCLE_PHASE5_PHASE4D_20.svg)

![Phase 5 polar Circle comparison, seeds 0–19](assets/CIRCLE_PHASE5_PHASE5_20.svg)

The reproducible first examples are seed 0, seed 37, and seed 211. They differ in graph layout, endpoint sector, and solution path while preserving the same polar envelope. Seed fingerprints and per-seed records are in the audit JSON. A browser preview was visually inspected in Traveler’s Map and Camp at Dusk at 390×844; the entire Circle and Steering Pad remained visible and the overview was not clipped. Browser mouse/drag interaction is not equivalent to iPhone touch evaluation.

## Seeded production audit

`docs/CIRCLE_PHASE5_500_SEED_AUDIT.json` records seeds 0–499 from the production `getShape('circle').generator(...)`, followed by the authoritative tracer. All 500 passed and all 500 layout fingerprints were unique. Each sample validated connected reciprocal topology, terminal exit and zero gated regions, solution replay and final ink endpoint, post-completion lockout, every graph passage in both directions, an off-center passage probe, append-only backtracking, one adversarial closed-wall sweep with same-gesture redirection, unauthorized entrance-boundary blocking, and accepted route points against the combined pencil/ink/wall footprint.

| Measure | 500-seed result |
| --- | ---: |
| Valid / failed | 500 / 0 |
| Unique layouts | 500 |
| Generation attempts, mean / median / P95 / max | 11.14 / 10 / 22 / 28 |
| Generation time, mean / median / P95 / max | 190.7 / 154.0 / 406.7 / 955.9 ms |
| Solution length in world units, mean / median / min / P95 / max | 4.598 / 4.597 / 2.376 / 5.705 / 6.636 |
| Meaningful decisions, mean / median / min / max | 10.38 / 10 / 8 / 14 |
| Solution junctions, mean / median / min / max | 11.68 / 12 / 8 / 16 |
| Optional branches, mean / median / min / max | 13.24 / 13 / 7 / 19 |
| Largest optional branch length, mean / median / P95 / max | 2.967 / 2.718 / 5.059 / 7.064 world units |
| Dead ends, mean / median / min / max | 19.35 / 19 / 13 / 25 |
| Accepted route clearance margin, min / mean | 0.01682 / 0.01701 world units |
| Authoritative tracer solution segment, median / P95 / max | 0.042 / 0.152 / 15.840 ms |
| Authoritative tracer closed-wall sweep, median / P95 / max | 0.110 / 0.282 / 1.583 ms |

Generation durations are workstation measurements and vary with system load. The maximum attempt count equals the bounded retry limit; no sample failed, but the retry distribution shows candidate selection is still the main generation cost. Tracer timings exclude browser rendering and physical iPhone frame pacing. The geometry profile itself is unchanged by audit-harness updates.

Previous Phase 4D report values supplied with this task were mean generation 209 ms, P95 498 ms, max 860 ms, mean attempts 3.07, and max attempts 15. The polar version takes more candidate evaluation for its structured endpoint/route-quality filter: final mean was 191 ms, P95 407 ms, max 956 ms, mean attempts 11.14, and max attempts 28. One generation outlier exceeded the prior reported maximum; this single workstation batch does not establish a repeatable slowdown, but it warrants keeping the worker and measuring on target hardware. The bounded search reached the limit for at least one valid maze, so it is not a zero-retry-cost improvement. Generation continues to use the existing worker in public Circle, so this work does not block the UI synchronously. Worker serialization/hydration rebuilds the runtime collision index from the serialized visible geometry.

## Recoverability and limits

- Public Circle is a single registry entry and Surprise Me still sees only that entry.
- The former masked-grid Circle remains available through `fallbackGenerator`.
- Phase 4D remains accessible only through the QA legacy comparison launcher; its description now identifies it as legacy and no longer claims normal Free Play uses it.
- Classic and the other eight shaped mazes continue through their existing grid backends.
- The polar walls are regular concentric/radial geometry by design. Future curved silhouettes such as Heart or DJ Penguin may need a separate provider; this release does not add those providers.
- A potential future center-destination variant needs its own explicit terminal-region and completion contract; this perimeter-exit implementation must not infer completion from entering the central region.
- No physical iPhone verification or player acceptance is claimed here.

## Future architecture recommendation

Keep generation/collision providers separate (rectangular grid, masked grid, polar Circle, and a future shape-conforming provider) behind the existing gameplay adapter. Share Steering, timer, permanent ink, completion presentation, and navigation only where the geometry provider can answer legal movement and finish-crossing queries authoritatively. Do not begin Heart until the player has reviewed the Circle baseline and the movement diagnostics identify whether the remaining jerkiness is frame pacing, collision contact, or another device-specific cause.
