# Heart Phase 6 — Shape-Conforming Maze Baseline

Date: 2026-12-03

Geometry model: `heart-curvilinear-cell-maze-v3`

Build: `2026.12.03-heart-phase6-shape-conforming-1`

Seed audit: `docs/heart-phase6-audit/seed-results.json` and `.csv`

## Summary

Heart now uses its own shape-conforming curved-region maze generator in ordinary Shaped Mazes. The prior masked-grid Heart remains available through the registry's `fallbackGenerator`. Circle keeps its accepted polar backend; Classic and the other seven masked shapes keep their existing backends.

The selected design is a structured curvilinear mesh. It is not a square maze clipped to a heart and does not use independently overlapping passage tubes. A canonical analytic heart contour defines the outer rim. Two homothetic interior contours create curved bands, eight angular sectors divide each band, and a small center region joins them. Logical edges are shared walls; selected edges are openings. The same curve definitions generate the SVG wall paths and indexed collision segments.

## Architecture investigation and selection

The evaluated options were heart-following bands, an unconstrained curved graph, and a deformed grid. The banded mesh was selected because it gives each passage a deliberate region and each connection a specific shared wall, much like the successful Circle model, while allowing the boundary to remain heart-shaped. An unconstrained graph risks recreating the confusing tube overlaps seen in earlier Organic Circle trials. A deformed square grid would retain a visible lattice and distort clearance near the notch and point.

Naively offsetting a concave heart inward can pinch or self-intersect at the notch and tip. Instead, the implementation samples the heart contour by ray angle from a fixed interior anchor and scales each ray homothetically. This preserves the contour's lobes and notch topology. The vertical notch and point axes are kept as closed sector dividers; the center and neighboring bands provide legal routes around those constrained seams.

## Shape and topology

- Outer silhouette: classic analytic heart curve with balanced lobes, a centered notch, and a broad, tapered lower point.
- Interior bands: scale factors `[1, 0.68, 0.36]`, with logical boundaries at insets `0.13` and `0.26` world units.
- Regions: eight sectors in each of two bands plus a center region, for 17 connected regions.
- Passage graph: 19 reciprocal internal connections and cycle rank 3.
- Topology generation: randomized spanning tree over geometrically usable shared walls, then three controlled loop openings. Vertically aligned notch/tip dividers are excluded from openings.
- Every selected opening is checked for a physically legal route in both directions before the maze is accepted.
- Exit: an outer-band leaf, exactly one internal connection, and zero regions gated behind it.

Seeded endpoint selection considers outer-band cells away from the tight vertical axes. It rejects pairs with less than `0.72` world units of straight-line separation, solution length below `1.6`, fewer than four meaningful route decisions, fewer than two transitions between regions, or a largest optional branch shorter than `0.25`. Among the top-scoring candidates within 90% of the best score, the seed selects one, preserving endpoint variety.

## Walls, collision, and movement

The boundary is represented by 2,048 deterministic samples of the same heart curve used by the SVG. Curved internal band dividers use sampled contour segments with a maximum segment step of `0.005` world units; radial dividers share their exact endpoints with those contours. SVG paths are emitted from those same point arrays. Collision segments carry stable wall IDs, wall types, wall-specific stroke half-widths, and the `0.00018` world-unit geometry allowance. The reported contour approximation tolerance is `0.00001` world units.

Collision uses the existing continuous organic tracer and spatial index. Heart supplies a local-boundary outward exit test; movement is not forced through polar or grid transitions. The solution goes to the exact boundary portal, then outward along the local normal derived from the heart curve. Only that portal can complete. Entry into the final region alone does not complete.

The moving footprint is the outer envelope `max(marker outer radius, ink radius)`, plus the actual wall's stroke half-width and geometry allowance. The marker radius is `0.0325`, ink radius `0.01305`, internal wall half-width `0.006235`, and outer rim half-width `0.00812` world units. These give required center clearances of `0.038915` at internal walls and `0.0408` at the outer rim. The smallest accepted legal pencil-center range is `0.084741` world units. At a 400 CSS-pixel-wide SVG, that normalizes to about `14.61` CSS pixels; the actual display-space value scales with the rendered SVG width. This is a world-space clearance report, not a matched viewport comparison with Circle; equal-viewport DOM measurements and physical feel remain outstanding.

Heart uses the accepted Circle speed cap of `0.42` world units/second as a provisional starting point. Steering dead zone, full-speed deflection, response curve, frame cap, release behavior, and Steering Pad dimensions are unchanged. Permanent ink continues to append accepted movement through the shared chunked renderer; rejected movement does not enter the route.

### Collision-query performance correction

The first full audit found correct collision decisions but slow generation: the legality predicate asked the spatial index for the nearest wall over a broad `0.22` world-unit neighborhood even though it only needed to know whether any wall intersected the pencil's clearance envelope. A CPU profile attributed about 1.5 seconds of a 2.9-second seed-48 run to `nearestSurface` queries.

The final implementation adds an indexed `hasClearance` query. It visits only bins within the maximum mathematically relevant center-to-wall distance and rejects if an exact segment-distance check violates that wall's stroke-specific threshold. Detailed nearest-wall queries remain available for diagnostics. The independent rendered-SVG reference audit was rerun after this change.

## Visual iteration

The first experimental mesh used different sector counts in adjacent bands. Its doors did not line up reliably; representative seeds exposed physically inaccessible selected connections. The mesh was revised to matching eight-sector bands, and the notch/tip axes were kept closed. Route checks were then made bidirectional and candidate validation now rejects any opening that is not physically usable.

The final contact sheet compares the preserved grid Heart with 20 reproducible curved candidates:

![Grid fallback and 20 shape-conforming Heart samples](assets/heart-phase6-contact-sheet.svg)

The samples show the heart silhouette, curved band walls, taper, and deliberately opened connections. Routes vary by seed. Both lobes appear on the selected solution route in 335 of 500 mazes; the left lobe is used in 402 and the right in 433. The solution is not forced to traverse both lobes every time. The grid Heart remains a useful direct visual fallback, but the curved bands make the new maze geometry respond to the silhouette rather than square-cell boundaries.

## 500-seed production-path audit

Seeds `0–499` were generated by `createHeartMaze`, then checked using the production passage validator and tracer. Each sample verifies connected reciprocal topology, every selected opening in both directions, legal solution traversal, designated outward completion, no post-completion movement or ink, and an unauthorized exterior probe. Independent collision checks parse the rendered SVG walls and compare them against production legality and swept movement.

| Measure | Result |
|---|---:|
| Valid / invalid | 500 / 0 |
| Unique geometry fingerprints | 500 / 500 |
| Completed authoritative traces | 500 / 500 |
| Independent point checks | 19,000; 0 false positives, 0 false negatives |
| Rendered-wall swept checks | 2,000; 0 false positives, 0 false negatives |
| Generation attempts | mean 2.50; median 2; P95 6; max 14 (limit 64) |
| Generation time (workstation) | mean 104.93ms; median 81.12ms; P95 235.52ms; max 438.58ms |
| Full sample including independent checks | mean 183.11ms; median 164.57ms; P95 325.93ms; max 487.45ms |
| Solution length (world units) | min 1.616; mean 2.975; median 2.930; P10 2.136; P90 3.846; max 4.884 |
| Meaningful decisions on solution | min 4; mean 4.612; median 4; P90/P95 6; max 7 |
| Route junctions | min 4; mean 4.612; median 4; P90/P95 6; max 7 |
| Optional branches | min 2; mean 4.196; median 4; P90 5; max 7 |
| Largest optional branch length | mean 2.282; median 2.200; P95 3.404; max 4.798 |
| Largest optional branch depth | mean 0.949; median 0.815; P95 1.841; max 2.661 |
| Dead ends | mean 3.56; median 3; P95 6; max 8 |
| Minimum legal pencil-center width | 0.084741 world units in every sample |

The independent point reference checks the high-level legal region from the displayed SVG line geometry rather than using the production wall index. The swept reference independently checks the pencil capsule against rounded rendered SVG wall segments. The audit's 2,000 movements sample off-center positions in the inner curved band. These comparisons establish the tested samples and offsets; they are not a proof for every arbitrary steering trajectory.

The final workstation generation timing improved from the first full audit's 695.59ms mean, 454.30ms median, 1,656.38ms P95, and 4,720.69ms maximum to 104.93ms, 81.12ms, 235.52ms, and 438.58ms respectively after narrowing the clearance query. This is workstation evidence only; no iPhone generation timing is claimed.

Per-seed topology and portal metadata are retained in `docs/heart-phase6-audit/seed-results.csv`; aggregate results and failure list are in the JSON file. The audit currently records no failed seeds and no fallback use.

## Integration and preserved behavior

- Heart is the single ordinary Free Play Heart entry and uses the organic worker path.
- Surprise Me includes it through the existing validated shape registry; no duplicate Heart is added.
- Restart retains the generated instance; New generates another maze of the selected Heart shape.
- Back uses the existing Shaped Maze selection route.
- The grid Heart remains available via `fallbackGenerator`.
- Circle continues to use its polar generator and collision policy. A fresh seed-by-seed comparison against all 500 Phase 5C stored fingerprints (seeds 0–499) matched 500/500 with no mismatches; the exact comparison rows are in `docs/heart-phase6-audit/circle-fingerprint-comparison.json` and can be regenerated with `npm run compare:circle-phase5c`. Classic and other masked shapes are not rerouted.
- Timer, completion card, input cancellation, ink, settings, and theme rendering continue through shared gameplay surfaces.
- QA diagnostics identify the organic shape, speed units, boundary exit, geometry bounds, and layout fingerprint. Circle-specific motion capture remains scoped to Circle.

## Validation and limitations

`npm run check` passed 207 tests (0 failed, 0 skipped); 12 Heart-specific tests cover geometry, worker serialization/hydration, public registry/fallback, route replay, exit semantics, collision-reference checks, off-center swept moves, append-only backtracking ink, and Circle-speed preservation. The same run retained the existing Classic, Circle, and other-shape regressions. `git diff --check` passed.

Desktop Chrome inspection confirmed ordinary Free Play can launch Heart and that the contact sheet is readable. Exact mobile emulation was unavailable in the browser tool during this pass, and no physical iPhone test was performed. SVG scaling is viewBox-preserving, but actual mobile touch feel and per-viewport screen-space clearance still need informal player feedback. The minimum point in the narrow lower taper is intentionally not an opening; the maze remains connected around it.

The archived grid Heart fallback is maintained in source and registry only; no player-facing fallback selector was added. If future feedback reveals a shape-specific issue, the registry generator can be switched back without removing the new geometry or audit artifacts.
