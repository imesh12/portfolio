# TASK 002 — Independent review handoff

Final approval is the project owner's. Please do not treat anything in these reports as visual sign-off.

## Run it
```
pnpm dev                       # http://127.0.0.1:5173
#   dev-only query flags: ?inspect (test probes)  ?bodies=4  ?rope=3.1  ?camz=17  ?tk=5.5&tc=0.9 (torsion)
#   Physics debug switch (dev) also draws ribbon frame axes (tangent green, width red, normal blue)
pnpm build && pnpm preview     # production behaviour
npx playwright test            # 31 tests; needs Edge. SOFTWARE_GL=1 forces software rendering
OUT=<folder> npx playwright test capture   # baseline-style measurement harness (opt-in)
EVIDENCE=1 npx playwright test evidence    # regenerate screenshots + video
PERF=1 npx playwright test perf            # frame-time / memory measurements
```

## Read these first (in order)
1. `docs/TASK_002_BASELINE_ANALYSIS.md` — parameters and measured defect.
2. `docs/TASK_002_IMPLEMENTATION_REPORT.md` §2 (root cause), §4 (before/after).
3. `docs/TASK_002_VALIDATION_REPORT.md` §3 (what went wrong during development).

## Source to inspect
| File | What to check |
| --- | --- |
| `src/badge/ribbonMath.ts` → `RibbonFrames.update()` | double-reflection transport (step 4), end-twist unwrapping (step 5: `d = atan2(sin, cos)`), linear twist distribution (step 6), degenerate guards; `maxLocalTwist()` metric |
| `src/badge/torsion.ts` → `useStrapTorsion`, `nearestFace` | **the actual fix**: torque sign/axis, clamp `±maxAngle`, uses the same solver/clip point as the renderer; 0.7π release threshold |
| `src/badge/Ribbon.tsx` → `useFrame` body, `makeRibbon`, `drawFabric` | fresh `matrixWorld` before `CLIP_LOCAL` transform; two-layer buffer layout and winding; UV (`v = −arc/TILE`, flipped `u` on back layer); preallocation; DEV-only diagnostics |
| `src/badge/interaction.ts` → `down`/`move`/`finish`, `useBeforePhysicsStep` | swing-twist yaw split, yaw clamp, frustum bounds + reach clamp, follow filter, velocity estimation and release clamps, cleanup paths, keyboard flip |
| `src/badge/BadgeRig.tsx`, `config.ts` | N-body rope generation, joint lengths = total/N, anchor derived from rope length, masses, damping |
| `src/badge/BadgeModel.tsx` | `LOOP_X` widening of the swivel loop only |
| `src/badge/BadgeViewport.tsx` | lifecycle pause logic (unchanged), soft shadows, `PerfProbe` (DEV) |

## Tests to inspect
`tests/ribbon.unit.spec.ts` (all; esp. "180 degree … ONE half twist", "twist is continuous…"), `tests/badge.spec.ts` R2, R4, R6, L1–L5; check that edits to the 10 preserved Phase 1 tests (listed in the validation report §2) are acceptable.

## Questions for the reviewer / owner
1. **Is the strap behaviour right?** In particular: should releasing a card turned > 126° settle on its back with a permanent half twist (current), or always return to the front?
2. **Body count:** data show no measurable benefit of 6 over 3–4 bodies (impl. report §3). Compare `?bodies=4` vs the default 6 on a real GPU.
3. **Rope length 4.2 / anchor y 5.7:** trade-off between lateral range and visible strap length at this framing.
4. **Settling time** (~7.7 s to speed < 0.05) and torsion constants (k=5.5, c=0.9, from an inertia estimate only) — tune by feel with `?tk=&tc=`.
5. Nelson-reference similarity (strap length in frame, curvature, piping) is a subjective judgement I could not make; I did not re-inspect the live site.

## Manual GPU / device checks still required
- 60 fps on your real desktop GPU at your real DPR (1.5–2); mobile devices (only Pixel 7 emulation was run); Safari/Firefox (only Edge tested).
- Watch `evidence/task-002/after/interaction.webm` and then try: slow drag, fast flick, diagonal extension, repeated spins (strap should never show repeated pinches), flip with Enter, reset.
- Reduced-motion and WebGL-blocked paths in a real browser profile.

## Known unverified items
Magnitude of the old one-frame endpoint lag; behaviour of the production bundle under test automation (probes are DEV-only); cross-browser rendering; unmount cleanup listener removal (indirect only).

## Housekeeping
- `meshline` remains installed and unused (unchanged by request). No Git operations were performed.
- Phase 1 evidence: `playwright-results.json` there was overwritten by accident and could not be restored — see `evidence/phase-01/NOTE-playwright-results-json.md`.
- Reference screenshots live in `C:\Users\cs_in\Downloads\` and were deliberately **not** copied into the project (they contain a third party's photo).
