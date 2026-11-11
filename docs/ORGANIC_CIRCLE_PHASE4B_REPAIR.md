# Organic Circle Phase 4B Reconstruction

## Purpose and scope

This report records the repair of the QA-only Organic Circle prototype after physical iPhone testing found walls crossing one another, disconnected-looking curves, ambiguous junctions, and disagreement between what looked open and where the pencil could move. The public grid-based Circle and all Classic and released masked-grid mazes remain on their existing geometry backend. Organic Circle remains absent from the public shape registry and Surprise Me pool.

The earlier [Phase 1 design report](ORGANIC_MAZE_GEOMETRY_PHASE1.md) and [historical 500-seed report](ORGANIC_CIRCLE_QA_AUDIT.md) are retained as historical evidence. The Phase 4B measurements are in [the new audit summary](ORGANIC_CIRCLE_PHASE4B_AUDIT.md) and its per-seed [JSON data](ORGANIC_CIRCLE_PHASE4B_AUDIT.json).

## Confirmed root causes

The original renderer made wall lines by independently offsetting each sampled Bézier centerline. At junctions, each curve estimated its own local normal, then some offsets were trimmed by a fixed junction amount. Those independent strokes were neither joined nor unioned. At bends and intersections, the strokes could cross, leave visible gaps, or place an apparent wall through a junction.

Collision used a different interpretation: the pencil center was accepted when its distance to any centerline segment fell within a corridor tube. Thus the trace session could move through the union of the tubes even when the independently drawn offsets showed a barrier. Conversely, an offset gap could look passable even when no centerline tube reached it. A second confirmed mismatch was the old 0.002-world-unit collision inset: the player marker radius plus the ink half-width total about 0.0369 world units, so both could visibly protrude across a wall while the center point still passed collision.

Earlier automated checks verified graph connectivity, replayed the graph’s centerline solution, and checked that SVG strings contained curved paths. They did not sample the rendered wall boundary against the collision field, validate all wall junctions, or assert that every accepted ink point retained marker and stroke clearance. Those tests were insufficient for this visual/physical mismatch.

During reconstruction, an additional contour-generation defect was found before the full audit: distance-index bins with no nearby segment returned infinity; marching interpolation over finite/infinite values emitted `NaN` SVG coordinates. The contour builder now searches neighboring bins near the boundary and safely caps wholly empty samples. The regression suite rejects non-finite path coordinates.

The submitted historical iPhone screenshots were not present among the files available to this workspace. The reported characteristics above are taken from the user’s brief; the local pre-repair browser preview was inspected independently and not represented as the missing iPhone screenshots.

## Geometry architecture

Organic Circle keeps an embedded planar passage graph, but the graph is now turned into one physical corridor region: the union of round capsules swept along the sampled curved polylines. The spatial segment index supplies the nearest-centerline distance. The collision system tests membership in this region with a center clearance; the SVG wall lines are the boundary contours extracted from that same distance field. Intersections and forks therefore become one open region instead of crossing per-edge wall strokes.

The Circle’s outer rim remains a distinct authoritative boundary. It is rendered as circular arcs with only the declared entrance and exit gaps. Corridor contours are clipped to the rim, so internal paths meet the portal region rather than continuing across the exterior. The tracer still permits outward completion only through the designated exit crossing; the entrance is not a second outward escape.

### Corridor and clearance values

| Measure | Value | Meaning |
|---|---:|---|
| Circle radius | 0.94 world units | Circular playable boundary |
| Corridor width | 0.13 world units | Capsule union and visible corridor width |
| Centerline half-width | 0.065 world units | Visible wall contour threshold |
| Pencil marker radius | 0.0238 world units | 4.1 SVG-unit radius mapped to world coordinates |
| Ink half-width | 0.0131 world units | Half of the 4.5 SVG-unit trace stroke |
| Legal pencil-center radius | 0.0281 world units | Half-width less marker and ink clearances |
| Candidate corridor separation | 0.1508 world units | Nonincident centerline clearance threshold |
| Contour sample spacing | 0.006 world units | About 1.03 SVG units at a 400-unit view box |
| Trace substep spacing | At most about 0.00432 world units | Swept checks between proposed positions |

The shown wall edge is the outside of the passage; the pencil center is constrained inward by its visible marker and ink footprint. This allows the marker to approach and touch the visible wall without its center or permanent stroke crossing it. The maze coordinates are independent of the viewport; only the SVG mapping changes.

The marching-squares contour uses linear interpolation between signed-distance samples and an actual field sample to resolve ambiguous saddle cells. Empty bins are treated as safely outside the corridor. The SVG uses finite, sampled line segments for the contour. The collision query uses the same polyline capsules, rather than the raster contour, so the displayed/collision boundary difference is bounded by the contour discretization and measured in the audit.

## Graph and passage construction

Seeded disk points and a minimum-spanning tree form a connected, irregular embedded graph. Sampled cubic Bézier curves form the passages. A bounded reconnect search adds a declared graph loop only when its candidate passage has the minimum separation from unrelated passages. Portal candidates attach to graph leaves; the start and terminal exit are selected from sufficiently separated candidates whose shortest route passes the existing solution-quality rules.

Nonincident centerlines are rejected when their segment distance falls below the configured separation. Their capsule regions therefore cannot merge. Edges that share an explicit node meet in a deliberate junction. The accepted graph edge polylines are checked against the geometry region; adjacency remains reciprocal and connected. The collision region adds no movement branch beyond actual capsule overlap.

The generator remains bounded by its existing 96-attempt ceiling. It preserves seeded topology, curve controls, portals, solution, and layout fingerprint. The exact acceptance, failure and timing counts for seeds 0–499 are recorded in the Phase 4B audit artifacts.

## Collision, steering, ink, and completion

`createOrganicTraceSession` remains the geometry tracer. Proposed steering displacement is subdivided into short world-space steps. Each candidate must pass the circle/exit rule and capsule-region clearance. On a rejected sample, binary search returns the pencil center to its last legal location. The rejected remainder creates no ink; the active steering gesture can be redirected without lifting. Backtracking appends new points and does not erase prior ink.

The shared game controller still owns the timer and inline completion state. Organic completion is committed only after the segment crosses the declared circular exit boundary in the outward direction and within its portal aperture. A large movement request is processed through the swept samples; successful completion clamps the final route at the approved outside finish position and prevents later movement.

Classic and masked-grid geometry continue through the existing grid tracer. No Steering Pad dimensions, speeds, input rules, or public selection routes were changed.

## Visual review

Before the large audit, a contact sheet of seeds 0–19 was generated from the production generator and inspected in the local browser at a 1280×720 desktop viewport using 0.005-world-unit contours. After that visual review, contour sampling was tuned to 0.006 world units; the automated boundary error limit is checked at seed level in the Phase 4B audit. The reviewed samples show complete curved corridors, recognizable circle rims, varied portal placement, and distinct forks/branches. They had no invalid SVG coordinates, detached contour fragments, or visible wall strokes crossing a legal junction. This is desktop browser visual review, not physical-device validation.

The prototype is immediately distinguishable from the released grid Circle: the walls trace a continuous curved corridor network with irregular bends, rather than cell-to-cell straight passages. The Circle is not a concentric-ring or radial maze.

## Audit results

The 500 production samples (seeds 0–499) yielded 500 valid unique fingerprints and zero failures. The shared renderer/collision contour error was sampled at 85,994 points; the maximum measured distance error was 0.003188 world units against a 0.004 limit. The full statistics and seed-level records are in the Phase 4B audit files.

Generation mean/P95/max was 105.449/200.982/371.598 ms, compared with the historical 82.395/222.084/369.339 ms. The new mean is about 28% higher, while P95 is lower and the maximum is approximately unchanged. Retrying happened on 429/500 seeds, mean attempts were 6.24, and the maximum was 28, essentially the historical retry profile (427/500, 6.37 mean, 28 maximum). Mean/max authoritative trace replay was 1.793/35.597 ms; the mean remains under 2 ms, and the high maximum is an isolated route replay. These are desktop development measurements, not iPhone timing.

Each audit sample also replays its accepted solution through the production tracer and verifies the outward exit, post-completion movement lockout, unauthorized entrance/rim rejection, a high-speed curved-wall stop, immediate legal redirection, and ink retention. A contour-boundary sample set is checked per maze. Failed samples are fatal to the audit rather than omitted.

Historical baseline results are available in `ORGANIC_CIRCLE_QA_AUDIT.md` and its JSON. The historical renderer used independent offset wall samples and did not measure contour/collision agreement; its favorable topology/tracer figures do not establish visual acceptability.

## Known limitations and remaining acceptance

- Local browser capture was available at desktop size; the Windows browser interaction service stopped before mobile viewport emulation could be established. No 390×844 or other phone-size browser measurement is claimed here.
- No physical iPhone retest has occurred. In particular, the player must confirm readable junctions, comfortable steering around bends, and agreement between the pencil and wall at real display scale.
- The capsule union intentionally produces a slightly broader opening around a declared graph junction. The generator’s graph and collision surface must continue to be audited together when corridor or point density changes.
- Contour construction adds bounded preprocessing per accepted maze. Seed-level generation timings in the new audit are needed to evaluate the tradeoff against the historical generator.
- Organic Heart and other freeform shapes remain out of scope until the user accepts this Organic Circle on an actual iPhone.

## Physical iPhone acceptance plan

Launch `?qa=1`, open QA configuration, launch Organic Circle, and record its shown seed/fingerprint. Test both themes and several seeds. Follow visible open corridors through bends and forks; gently approach straight, shallow-angle, and tight curved walls; confirm a hard stop and immediate redirection; backtrack and confirm ink remains inside the corridor; verify no crossing through the rim except the marked exit; trace through the exit and verify the final stroke and inline completion. Restart the exact seed and use New to generate a different maze. Finally confirm the released grid Circle and public shape/difficulty routes are unchanged.
