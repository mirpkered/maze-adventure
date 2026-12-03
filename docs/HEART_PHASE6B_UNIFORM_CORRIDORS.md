# Heart Phase 6B — Uniform Corridors

Date: 2026-12-03

Status: selected development profile; corrected production-path audit passed on seeds 0–499.

## Player feedback and design decision

Phase 6 produced a recognizable heart and acceptable basic movement, but the lobes felt exaggerated and passage widths changed through the tapered portions. The user explicitly rejected another set of scaled-down heart outlines. Phase 6's geometry remains recoverable as `createLegacyHeartMaze`; the masked-grid Heart remains the shape registry fallback.

The design rule is now: **the silhouette determines where corridors go, not how wide the corridors are.** See [Shaped Maze Geometry Rules](SHAPED_MAZE_GEOMETRY_RULES.md).

## Root cause

Phase 6 scaled one heart contour about an anchor using `[1, 0.68, 0.36]`. For a ray from the anchor with boundary radius `r(θ)`, the two band gaps were `0.32 × r(θ)` in both cases. The radius is not constant around a heart, so this made upper-lobe, notch, body, and taper spacing vary together. The additional copies also repeated the outline's lobes and notch inside the maze. The minimum-width check could reject a globally narrow candidate, but it could not make each local corridor uniform.

The player's report of awkward movement in the taper is consistent with the changing layout clearance. No new steering defect has been established; the continuous tracer, Circle movement speed, and Steering Pad are unchanged.

## Outer silhouette

The previous outline measured 2.19 × 1.72 world units (width/height 1.27), with a 0.41-unit center-notch depth. The selected outline measures 1.892 × 1.578 (ratio 1.20) with a 0.16-unit notch depth. It keeps two upper lobes and a lower point while reducing the exaggerated notch and width. A comparison with two narrower alternatives is at [the silhouette comparison](assets/heart-phase6b-silhouette-comparison.svg).

The analytic contour uses a horizontal scale of 0.946 and a vertically expanded, translated classic-heart polynomial. Boundary sampling remains deterministic and shared by rendering, clipping, and collision.

## Geometry selected

The production Heart now uses a jittered, clipped planar Voronoi scaffold for logical adjacency and an explicit passage graph. It does not use scaled heart contours or a square lattice. Maze passages are the union of fixed-diameter curved centerline tubes clipped to the Heart boundary.

- Target ordinary corridor diameter: **0.150 world units**.
- Width tolerance: **±0.015 world units** for ordinary centerline cross-sections.
- Site spacing: 0.28 world units; paths that cannot keep the required separation are rejected.
- Typical accepted layout: 15–16 playable regions, a spanning tree plus two controlled loops, node degree capped at three.
- The narrowing lower area naturally receives fewer sites and routes; no corridors are compressed to preserve a band count.
- Both lobes are available to the topology. The solution can use either or both; representative solutions use both in most samples.
- The central notch is an actual closed perimeter boundary. Interior paths do not reproduce it as smaller V-shaped copies.
- The tip is tapered by the exterior mask; no narrow decorative corridor is forced to the exact point.

The topology starts with a randomized spanning tree. Two additional long-cycle connections are selected while keeping the designated exit node terminal. Candidate routing is checked for boundary clearance, overlap, connectivity, solution length, meaningful choices, branch depth, and exit quality. The endpoint picker varies legal boundary openings and scores route decisions, route length, branch depth, and endpoint separation.

### Curves and width

Passages pass through their selected planar doorway and are fit with sampled cubic curves. Longer handles around that doorway removed tight S-bends that caused tube contours to flare wider than the nominal width. Endpoint handles still respect the neighboring logical route. Geometry candidates that overlap, approach the rim too closely, or fail ordinary-width checks are rejected.

The selected geometry is a fixed-width centerline union. Its marching-square contours are used for both the SVG walls and collision segment data. The outer silhouette is the same analytic boundary used for clipping. Junctions are allowed to open where passages meet; ordinary route sections retain the target width.

## Pencil footprint and display clearance

The moving footprint remains the outer envelope `max(markerOuterRadius, inkRadius)`, not the sum. Current values:

- Marker outer radius: 0.03250 world units.
- Ink radius: 0.01310.
- Internal wall half-width: 0.006235.
- Outer rim half-width: 0.008120.
- Geometry allowance at an internal wall: 0.000120.
- Required internal center-to-wall clearance: 0.038855.
- Target nominal passage: 0.150; derived legal center travel width: 0.072290 world units.

At the 400-unit view box, 0.150 world units maps to 25.86 SVG units and 0.07229 maps to 12.46 SVG units. For an actual rendered SVG of CSS width `W`, expected ordinary width is `W × 0.15 / 2.32`; legal center travel is `W × 0.07229 / 2.32`. Browser DOM results are reported below after viewport checks. This preserves the accepted Circle's 0.15-unit nominal corridor and approximately 10.85 CSS-pixel legal travel at the reference rendered size.

## Rendering, collision, and completion

The SVG wall contours and collision segments come from the same sampled distance field and carry stable wall IDs and wall-specific widths. The existing continuous organic tracer performs hard-stop swept collision and immediate legal redirection. The pencil position remains continuous; no snapping, momentum, wall following, or movement-controller changes were added.

The exit remains a legal exterior opening with exactly one internal connection and zero exit-gated regions. The player must trace outward through that opening. Restart/New/Back, timer freeze, permanent ink, and completion layout continue through the existing organic gameplay adapter.

## Visual comparison artifacts

- [Twenty deterministic production layouts, including Phase 6 and the grid fallback](assets/heart-phase6b-uniform-width-contact-sheet.svg).
- [Measured passage cross-sections for seed 17](assets/heart-phase6b-width-visualization.svg).
- [Outer silhouette comparison](assets/heart-phase6b-silhouette-comparison.svg).
- Density and topology experiments remain available in [the density profile sheet](assets/heart-phase6b-dense-profile-contact-sheet.svg), [the Voronoi experiment](assets/heart-phase6b-voronoi-profile.svg), and [the offset experiment](assets/heart-phase6b-offset-prototype.svg).

The selected contact sheet shows varied spanning routes, two controlled loops, and several meaningful decisions. It is visually distinct from Phase 6's repeated heart outlines and from the masked-grid fallback. Small junction zones are wider by design; that is the principal remaining source of localized width variation.

## Representative sample and preliminary measurements

The final candidate was exercised on seeds 0–19 through the production generator and tracer before the full audit.

- 20/20 valid layouts; 20 unique fingerprints.
- 20/20 legal outward completion traces; zero collision-reference disagreements.
- 412 rendered-wall sweeps and 332 off-center passage sweeps; zero false positives or wall penetrations.
- Production ordinary width cross-sections: 332 samples, mean 0.150023, median 0.150005, P90 0.150044, max 0.150813.
- Independent rendered widths away from node transitions: 46 samples, mean 0.150275, median 0.150142, max 0.151188.
- Minimum legal center travel: 0.072276 world units.
- Generation attempts: mean 1.55, maximum 4.
- Workstation generation time: mean 551 ms, P95 903 ms, maximum 1,017 ms. Generation still runs in the existing worker.
- Solution length: mean 2.396, median 2.408, P10 2.114, P90 2.782.
- Meaningful decisions: mean/median 4.05/4; range 3–5.
- Optional branches: mean 2.9; largest optional branch depth mean 0.983.

These are a 20-seed design sample, not the final acceptance audit.

## Full 500-seed audit

The corrected production-path audit completed all 500 requested seeds. The audit used the production worker generator, geometry, tracer, and SVG wall serialization. Each seed was retained in the CSV, including its fingerprint, quality values, attempts, duration, reference comparisons, off-center checks, and completion result.

- **500/500 valid**, 0 invalid, 500 unique fingerprints, 500/500 solution traces completed, 0 fallbacks.
- 18,291 exhaustive point-reference comparisons: 0 false-positive rejections and 0 false-negative penetrations.
- 10,291 rendered-wall swept comparisons: 0 false positives and 0 false negatives.
- 8,291 off-center passage sweeps passed.
- Ordinary production cross-sections (8,291): min 0.149941, mean 0.150037, median 0.150012, P10 0.149983, P90 0.150055, max 0.156511 world units. All ordinary sections met the ±0.015 tolerance.
- Independent rendered ordinary cross-sections (1,348): min 0.149937, mean 0.150303, median 0.150218, P10 0.150041, P90 0.150699, max 0.151488.
- Legal pencil-center width: min 0.072231, mean 0.072264, median 0.072265, P10 0.072250, P90 0.072275 world units. This remains above the 0.06-world-unit acceptance floor.
- Logical-region count: 15 nodes in 212 mazes, 16 in 285, and 17 in 3 (mean 15.582); corresponding passage counts are 16, 17, and 18. Each generated graph is connected, reciprocal, and has exactly two controlled cycles. The exit node has degree one and exit-gated count is zero.
- Generation attempts: mean 1.432, median 1, P95 3, max 7. Generation time on this workstation: mean 499.8 ms, median 433.5 ms, P95 843.8 ms, max 1,921.3 ms. This is worker generation time, not iPhone timing.
- Solution length: min 1.801, mean 2.309, median 2.237, P10 1.859, P90 2.789, P95 2.925, max 3.534 world units.
- Meaningful decisions (equal to route junctions in this graph): min 3, mean 3.906, median 4, P90 5, max 6. Optional branches: mean 2.836 (median 3, range 2–5); largest branch length mean 1.472 (median 1.461, P90 2.254); largest branch depth mean 1.038 (median 0.991, P90 1.451). Dead ends: mean 3.728 (median 4, range 1–7).
- At least one lobe contributed to all audited solutions; both lobes were traversed by 330/500 solutions. Lobe use remains seed-dependent rather than forced.

The first full run exposed two disagreements at the collision threshold (seeds 109 and 425). Production contour coordinates had retained higher precision than the coordinates serialized into the visible SVG. The collision contours now hydrate from those exact emitted path coordinates. Both seeds were rerun and passed; the fresh full audit then passed 500/500. A dedicated regression test protects the rendered/collision coordinate identity.

Machine-readable results are preserved in [the summary JSON](heart-phase6b-audit/seed-results.json) and [the per-seed CSV](heart-phase6b-audit/seed-results.csv). The report contains no omitted or substituted seeds.

## Responsive browser review

Local Chrome responsive emulation inspected the ordinary Free Play Heart flow at 390×844, 375×812, 430×932, and 320×700 in the Traveler’s Map theme. At all four sizes the entire Heart, entrance/finish marks, steering field, and Back/Restart/New controls remained visible; no page-level overflow or clipping was observed. The 320×700 layout was also inspected in Camp at Dusk and retained the complete maze and controls. This was desktop Chrome device emulation, not physical iPhone or WebKit testing. The viewports were read from Chrome’s responsive toolbar; no direct DOM bounding-box capture was completed, so screen-space corridor widths below are estimates from the fixed viewBox and responsive CSS sizing, not measured element widths.

For a rendered maze SVG width `S` CSS pixels, the nominal 0.15-world-unit corridor is `S × 0.15 / 2.32` pixels and the minimum 0.07229-unit legal center travel is `S × 0.07229 / 2.32` pixels. At a 320-CSS-pixel viewport, the responsive layout constrains the maze SVG to approximately 280–295 CSS pixels, which corresponds to about 18.1–19.1 pixels nominal width and 8.7–9.2 pixels of legal center travel. Larger portrait widths increase this proportionally while preserving the same world geometry. These are layout-derived estimates and should not be confused with a physical-device measurement.

## Performance and known limitations

The curve/contour generator is substantially more expensive than the earlier two-band mesh; it averaged about half a second per maze on this workstation in the full audit. Worker execution keeps this off the UI thread, but iPhone generation latency has not been measured. The graph is intentionally modest rather than matching Circle's 85 regions. Cross-sections through a junction can span a wider opening than an ordinary corridor; the target applies to ordinary passages. There were 889 of 30,927 junction cross-sections without two opposing wall hits; these occur in open fork regions and are classified as junction transitions, not ordinary-width sections. The plotted contact sheet and width visualization are development artifacts, not runtime overlays.

No physical iPhone test was performed for Phase 6B. The accepted Circle, Classic mazes, other shaped generators, and steering control parameters are not changed.
