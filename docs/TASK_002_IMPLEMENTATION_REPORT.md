# TASK 002 — Implementation report

Status: **implementation complete, ready for independent review.** Final visual approval remains with the project owner. Nothing here claims visual equivalence with the Nelson reference.

## 1. Executive summary
The "chain of twists" in the upper strap was reproduced, measured and fixed. After three horizontal sweeps the Phase 1 strap carried **−23.38 rad (≈3.7 full turns) of twist and never unwound**; the same scenario on the final code ends at **−3.14 rad (one half twist, card settled on its back face)**. The strap is now a single continuous, wider (13.9 % of card width, was 9.8 %), readable fabric ribbon that stays connected to the swivel loop. Twisting is still physically possible (a held 126° rotation shows a controlled twist; keyboard flip shows exactly one half twist) but it is now resisted by the strap, so it cannot accumulate.

Environment note: Phase 1 forced software GL (3.4 fps). Headless Edge can in fact reach the machine's real GPU (**AMD Radeon Vega 8, D3D11**); all measurements below use it. Software GL can still be forced with `SOFTWARE_GL=1`.

## 2. Actual root cause (confirmed by measurement and source reading)
Reproduction: `tests/capture.spec.ts` against unmodified Phase 1 code (`evidence/task-002/baseline/`). Close-up `06-after-multi-sweep-closeup-top.png` matches the user's `our.png`.

| State (baseline) | card yaw | ribbon twist |
| --- | --- | --- |
| rest | −0.16 | 0.16 |
| held 300 px drag | −3.03 | −3.33 |
| held large diagonal drag | 2.92 | −9.23 |
| after 3 sweeps, settled | −1.75 | **−23.38 (unchanged 600 frames later)** |

Three combined causes, all verified:
1. **Unbounded drag rotation.** `interaction.ts` turned the card by `dx × 7/canvasHeight` ≈ 0.011 rad/px with no clamp: 300 px ≈ π. A few sweeps put several turns of yaw on the card.
2. **Nothing resists strap torsion.** The spherical joint is free about the strap axis and the strap had no torsional stiffness, so the card kept any yaw forever. (Real fabric untwists.)
3. **The ribbon rendered the entire accumulated angle.** `Ribbon.tsx` computed one continuous (correctly unwrapped) twist and spread it linearly along the whole strap; N·2π over a strap whose visible part is short pinches into N edge-on "links" — the chain/spiral in the screenshot.

So the angle bookkeeping was not a bug (unwrapping is what *allowed* multi-turn tracking); the bug was that the physics let the angle grow without limit and nothing opposed it.

Other TASK 002B candidates, checked against source:
- Frenet-frame flips / cross-product degeneracy: **not applicable** — Phase 1 already used parallel transport (`setFromUnitVectors`), not Frenet frames. Quaternion sign flips: not used.
- Per-segment independent orientation / repeated twist application: no; one scalar twist.
- **Render/physics sync (secondary defect, source-confirmed, magnitude not measured):** `Ribbon.tsx` used `card.localToWorld(...)`, which reads `matrixWorld` from the previous render, while rope bodies used `getWorldPosition` (refreshes). The clip end therefore lagged the rendered card by a frame. Fixed (`model.updateWorldMatrix(true,false)` before use).
- Texture: back face was mirrored (same single DoubleSide mesh seen from behind); `v` followed the curve *parameter*, not distance, so spacing was non-uniform. Neither causes the twist but both hurt legibility. Fixed.
- Triangle winding / normals: Phase 1 used DoubleSide + `computeVertexNormals`; no defect was observed; not measured.

A related defect I introduced and fixed during this work: first torsion attempt used a YXZ Euler split for drag rotation, which is ambiguous beyond ±90° yaw and corrupted the pose on the back face (twist −7 at yaw 0.24). Replaced by a swing-twist split about world Y.

## 3. Changes
### Geometry (`src/badge/ribbonMath.ts` new, `Ribbon.tsx` rewritten)
- `RibbonFrames`: centripetal Catmull-Rom → dense samples → **uniform arc-length** resampling; tangents by central differences; **rotation-minimising frames (double reflection)** from a fixed anchor orientation; end twist = angle about the end tangent between transported frame and card X axis, unwrapped for continuity; twist distributed **linearly in arc length**. Allocation-free after construction; degenerate/hairpin input guarded.
- Ribbon mesh: one indexed `BufferGeometry` with a front and a back layer (±0.003 offset, reversed winding), analytic normals, 64 segments (260 vertices), preallocated typed arrays, `DynamicDrawUsage`. Back layer has flipped `u` so text is not mirrored. `v = −arc/tileLength` keeps the texture at its true aspect (tile = 4 × width).
- 64 samples chosen over 32: arc-length spacing plus the doubled count keeps the bend silhouette smooth at the extreme drag; 96/128 not evaluated (no visible smoothing issue at 64, and frame cost is ~0.2–0.5 ms already). This is a judgement, not a measured optimum.
- Dev diagnostics (`?inspect`, DEV only): `window.__ribbon` (twist, local twist, width min/max, end residual, finiteness, update ms), `__ribbonSnapshot`, frame-axis overlay (tangent green / width red / normal blue) behind the existing "Physics debug" switch. Disabled in production builds.
### Physics (`config.ts`, `torsion.ts` new; `BadgeRig.tsx` rewritten)
- **Strap torsion**: torque `−k(θ−θ₀) − c·ω_axis` applied as a torque impulse to the card about the strap end tangent, each fixed step, while the card is dynamic. θ comes from the same `RibbonFrames` code (64 samples, same clip point) as the renderer. `θ₀` = nearest face on release (0, or ±π past 0.7π); keyboard Enter toggles 0↔π. k=5.5, c=0.9 chosen from the card's yaw inertia (≈0.21 for the 0.68 mass cuboid: ω≈5 rad/s, ζ≈0.35); **not swept** beyond checking the behaviour in tests.
- Rope: 3 → **6 bodies**, 2.34 → **4.2 total length**, anchor derived (`1.5 + L = 5.7`) so the rest pose is unchanged; rope mass 0.66 → 0.30 total (card 0.68 now dominates). Gravity (−40), damping (rope 1.65/2, card 1.45/2.5), 1/60 timestep, interpolation and solver defaults are **unchanged**. Rope-mass reduction was not evaluated in isolation.
- Rope length 4.2: with 3.1 or 2.34 a sideways drag along the taut arc lifted the card top out of frame; 4.2 keeps large lateral drags in view.
### Body-count comparison (TASK 002E; `evidence/task-002/body-count/`, same scenario, L = 4.2)
| bodies | link | max link stretch | settle (frames) | max local twist | ribbon ms | physics ms (mean) |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | 1.40 | 1.007 | 461 | 0.056 | 0.34 | 0.094 |
| 4 | 1.05 | 1.016 | 461 | 0.056 | 0.30 | 0.105 |
| 5 | 0.84 | 1.025 | 463 | 0.057 | 0.31 | 0.139 |
| 6 | 0.70 | 1.034 | 464 | 0.056 | 0.32 | 0.111 |
| 8 | 0.525 | 1.061 | 466 | 0.056 | 0.32 | 0.139 |
The data show **no quantitative advantage from more bodies** (twist smoothness and settle time are identical, stretch grows). By the "simplest stable" rule 3–4 would win. I kept **6** because the extra bodies add curvature degrees of freedom whose visual value I could not measure; it is a one-line change (`?bodies=4` in dev to compare). Reviewer decision.
### Interaction (`interaction.ts`)
Drag yaw gain ≈0.0065 rad/px (`4/stageHeight`; was 0.0114) and absolute yaw clamp ±1.1π; swing-twist pose split; exponential follow filter (30 s⁻¹) on the kinematic target; velocity and angular velocity estimated from the filtered motion; release clamps 7 u/s linear, 6 rad/s angular (was 4.5 linear, no angular clamp); drag bounds from the camera frustum (replaces fixed ±1.6·aspect / [−0.9, 1.1]) then the rope-reach clamp. Pointer capture, cancel/lost-capture/blur/visibility/unmount cleanup and the clip-path touch target are unchanged. Keyboard flip now toggles the torsion equilibrium (the card turns over physically) instead of snapping 180°.
### Texture / material (`Ribbon.tsx`)
Strap 0.19 → 0.27 wide; swivel loop widened ×1.32 (`BadgeModel.tsx`) so it fits; 256×1024 canvas fabric (twill, orange piping with highlight, "FORMLAB" lettering reading down the strap, un-mirrored on both faces); anisotropy = min(16, device max); `MeshPhysicalMaterial` roughness 0.9, light sheen. Original project branding only.
### Rendering sync / lifecycle
Fresh `matrixWorld` for the clip point (see §2). Soft shadows, 2048 map, softer shadow-catcher opacity. Offscreen / hidden-tab pause, context-loss and no-WebGL fallbacks (Phase 1) are retained and now tested.

## 4. Before / after
| Item | Phase 1 (measured / read from source) | Final |
| --- | --- | --- |
| Rope bodies | 3 | 6 |
| Total rope length | 2.34 | 4.2 (anchor y 3.84 → 5.7) |
| Ribbon samples | 32 | 64 (arc-length uniform) |
| Ribbon width (% of card) | 0.19 (9.8 %) | 0.27 (13.9 %); thickness 0 → 0.006 |
| Orientation | transport by `setFromUnitVectors` per curve-parameter sample, twist unwrapped, linear in parameter t | double-reflection RMF, arc-length sampling, twist unwrapped, linear in arc length, **bounded by physical torsion** |
| Twist after 3 sweeps (same harness) | −23.38 rad, never decays | −3.14 rad (one half twist) |
| Twist, held large diagonal | −9.23 | −3.16 |
| Twist at rest | 0.16 | 0.00 |
| Max local twist between adjacent samples (final, sustained interaction) | not measured | ≤ 0.056 rad (body-count runs), asserted < 0.25 in R3 |
| Physics vs render twist, held bent poses | n/a | worst 0.011 rad (was 0.3–0.7 in an intermediate build; test R6 asserts < 0.1) |
| Endpoint alignment | stale `matrixWorld` (one frame behind) | fresh matrix; end residual asserted < 0.08 rad |
| Gravity | [0,−40,0] | unchanged |
| Damping | rope 1.65/2, card 1.45/2.5 | unchanged (+ torsion c=0.9) |
| Drag range, held large drag | card (2.33, 1.52) | card dx +3.00 / −2.42 (horizontal), +2.88 (up-diag), −2.02 (down-diag); strap at 0.995 of full length in all four (R4) |
| Drag yaw | 0.011 rad/px, unclamped | 0.0065 rad/px, clamp ±1.1π |
| Automated tests | 10 Playwright (Phase 1, software GL) | 31 passed, 0 failed, 6 opt-in harnesses skipped |
| FPS (rest, headless Edge, Vega 8) | 59.97 | 60.07 |

## 5. Performance (`evidence/task-002/after/performance.json`)
Headless Edge 158, AMD Radeon Vega 8 (D3D11), 1440×960, DPR 1. Frame times are `requestAnimationFrame` deltas (60 Hz compositor-paced, so they show whether 60 fps is sustained, not spare headroom): rest p50 16.7 / p99 17.2 ms; ~20 s continuous dragging p50 16.7 / p99 17.3 / max 17.5 ms. Ribbon update ≈0.2–0.5 ms; Rapier step mean ≈0.11–0.13 ms (the ~20 ms `max` appears to be first-step warm-up; not isolated). Renderer: 10 draw calls, 3,902 triangles, 24 geometries, 9 textures; ribbon 260 vertices. JS heap after forced GC: −1.2 MB over the sustained drag (no growth; coarse). **Hardware performance on other GPUs, higher DPR, and real mobile devices is unverified.**

## 6. Remaining limitations
- Strap framing: with a tight, large-badge frame the strap leaves the top edge quickly; the Nelson page shows far more strap because its card is ~1/3 of the viewport. `?camz=17` (dev) shows a wider view (`after/14–16`).
- Settling takes ~460 frames (~7.7 s at 60 fps) to fall below speed 0.05; subjectively may feel long. Torsion and damping constants are not tuned beyond the inertia estimate.
- Releasing past 0.7π settles on the back face with a permanent half twist (by design); below it, returns to front.
- Body count 6 vs 4 undecided on visual merit (§3).
- Rope mass change and rope length change were not evaluated in isolation.
- I did **not** re-open the live Nelson site or the Vercel article in this task; behaviour targets come from the three provided screenshots (`Downloads\our.png`, `nelson1.png`, `nelson2.png`, not copied into the project) and Phase 1 research notes.
- I did not watch `after/interaction.webm`; it exists and was produced by the evidence script, but motion quality is for a human to judge.
- Nothing here establishes exact visual equivalence.

## 7. Evidence
`evidence/task-002/baseline/` (before), `after/` (final: 01–16 shots, `interaction.webm`, `shot-measurements.json`, `performance.json`), `after-same-scenario-as-baseline/` (identical harness to baseline, final code), `body-count/`, `intermediate-stage1-torsion-only/` (superseded), `playwright-final-run.log`, `playwright-results.json`.
