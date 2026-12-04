# Heart Phase 6D-1C — Visual Review

**Research only:** the production game remains unchanged. These are static prototype images, not playable gameplay or physical-device results.

## Strongest current direction: G6

G6 uses three deliberately authored curved wall families: two broad sweeps and a lower-body return. The same fixed template produced 94 connected logical regions across ten deterministic seeds. Its 115 sampled ordinary rail spacings measured 0.149999–0.150000 world units, within the 0.135–0.165 target.

The template is not ready for production. The raster clearance screen needed extra openings in four successful seeds and still failed seed 4 after 20 attempts. Some joins remain angular and the upper-right lobe has row-like arcs. Please review the images as a promising direction, not as an accepted Heart design.

### Accepted Circle and G6 at comparable scale

![Accepted Circle and G6 Heart at comparable scale](../assets/heart-phase6d1c/heart-phase6d1c-circle-comparison.png)

### G4 to G6 refinement

G6 adds curved wall structure through the lower body; G4 remains the simpler alternative.

![G4 and G6 comparison](../assets/heart-phase6d1c/heart-phase6d1c-g4-g6-comparison.png)

### Individual G6 layout — seed 1

[Open the full size PNG](../assets/heart-phase6d1c/g6-c2-maze-seed-1.png) · [Open the SVG source](../assets/heart-phase6d1c/g6/g6-c2-maze-seed-1.svg)

![G6 maze seed 1](../assets/heart-phase6d1c/g6-c2-maze-seed-1.png)

### Screened geometric route — seed 1

The blue route passed the independent 1-pixel raster clearance screen without repair. It was not executed by the production tracer.

![G6 seed 1 with raster-screened geometric route](../assets/heart-phase6d1c/g6-c2-maze-solved-seed-1.png)

### Other deterministic G6 layouts

![Five additional G6 layouts](../assets/heart-phase6d1c/heart-phase6d1c-g6-layouts.png)

### Width and clearance diagnostics

The cross-sections show sampled spacing between neighboring same-family rail polylines, away from family intersections. The legal-center visualization is a raster research screen, not production collision.

![G6 width samples](../assets/heart-phase6d1c/g6-c2-width-diagnostic.png)

![G6 clearance screen](../assets/heart-phase6d1c/g6-c2-clearance-diagnostic.png)

The face-centroid distribution is 18 upper-left lobe, 7 upper-right lobe, 19 upper-middle, 27 central body, 20 lower body, and 3 lower taper regions. This indicates the upper-right lobe still needs better integration.

![G6 region-centroid distribution](../assets/heart-phase6d1c/g6-c2-density-diagnostic.png)

### Wall template and full partition

![G6 primary curved wall families](../assets/heart-phase6d1c/g6-c2-lane-template.png)

![G6 complete shared-wall partition](../assets/heart-phase6d1c/g6-c2-partition.png)

### Earlier architectures

![Circle and G1–G5 architecture comparison](../assets/heart-phase6d1c/heart-phase6d1c-architecture-comparison.png)

![Silhouette comparison](../assets/heart-phase6d1c/heart-phase6d1c-silhouettes.png)

## Key results

| | G4 | G6 |
|---|---:|---:|
| Active regions | 69 | 94 |
| Width samples in target band | 100% of 114 | 100% of 115 |
| Raster route passes after up to 20 opening repairs | 10/10 | 9/10 |
| Worst repair count | 18 | 20 and still failed seed 4 |

G6 is more promising visually because the lower body participates more fully. Its remaining risk is not centerline rail spacing; it is whether its complete shared-wall carving yields reliably comfortable continuous routes at crossings and wall endpoints.

## Full research and data

- [Phase 6D-1C research report](../HEART_PHASE6D1C_DESIGN_FIRST_TEMPLATE.md)
- [G6 ten-seed metrics](../assets/heart-phase6d1c/g6/g6-c2-template-metrics.json)
- [G4 ten-seed metrics](../assets/heart-phase6d1c/g4-c2-template-metrics.json)
- [G5 rejected prototype metrics](../assets/heart-phase6d1c/g5-c2-template-metrics.json)
- [G6 authoring and audit script](../../scripts/phase6d1c/curved-wall-arrangement-g6.mjs)
- [Review artifact exporter](../../scripts/phase6d1c/render-review-package.mjs)

The decision for this phase is whether G6's curved-wall style is a direction worth refining. No production integration, merge, or deployment is part of this review.
