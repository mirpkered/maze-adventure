# QA board zoom prototype

This is a camera-only prototype, not a release approval. Start a local build
with `npm run dev`, open its advertised URL with `?qa=1`, then choose
**Free Play → Classic → Expert (20×20)**. The fit button appears only on that
board while QA is enabled. Normal sessions and other boards keep the full view.

- Pinch the board to magnify it up to 3×. Drag the enlarged board to pan.
  The steering pad remains below the board and controls the pencil as before.
- Tap **QA fit** to return to the full board. Pinching, panning, fitting,
  pausing, and exiting QA do not erase ink or change collision behavior.
- Starting a new maze or restarting an attempt fits the board again. Zoom
  is not written to saved preferences.
- On a physical phone, check both lift orders, resume at a tight turn,
  wall stops, and whether the fit button or magnified lines obstruct play.
