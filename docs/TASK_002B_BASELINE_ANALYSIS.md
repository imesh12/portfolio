# TASK 002B — Baseline analysis (accepted TASK 002 behaviour, before any elastic change)

Captured with `tests/elastic-measure.spec.ts` and `tests/perf.spec.ts` against the unmodified TASK 002 rig. Evidence: `evidence/task-002b/baseline/` (screenshots, `baseline.json`, `performance.json`). Previous reports and evidence (`docs/TASK_001_*`, `PHASE_01_*`, `TASK_002_*`, `evidence/phase-01/`, `evidence/task-002/`) were read and left unchanged.

## 1. Environment
Headless Microsoft Edge 158, **AMD Radeon Vega 8 (ANGLE / Direct3D 11)**, 1440×960 CSS px, DPR 1. Installed: React 19.2.9, three 0.183.2, @react-three/fiber 9.8.2, @react-three/rapier 2.2.0 on `@dimforge/rapier3d-compat` 0.12.0. No dependency was changed in TASK 002B.

## 2. Parameters verified against source (all match the values in the task brief)
| Item | Value | Where |
| --- | --- | --- |
| Rope bodies | 6 (+ fixed anchor), mass 0.30 total = 0.05 each | `config.ts` |
| Nominal rope length | 4.2 (6 × 0.7), joint = hard max-distance per link | `config.ts`, `BadgeRig.tsx` |
| Anchor | (0, 5.7, 0) = rest pin height 1.5 + 4.2 | `config.ts` |
| Card | mass 0.68, cuboid .97×1.42×.03 half-extents, spherical joint at card-local (0, 1.89, 0) | `BadgeRig.tsx` |
| Gravity / damping | [0, −40, 0]; rope linear 1.65 / angular 2; card 1.45 / 2.5 | `config.ts`, `BadgeRig.tsx` |
| Timestep | fixed 1/60, interpolated | `BadgeViewport.tsx` |
| Torsion | k = 5.5, c = 0.9, front/back equilibrium | `config.ts`, `torsion.ts` |
| Ribbon | width 0.27, 64 segments, rotation-minimising frames, uniform arc-length sampling, two-layer double-sided | `Ribbon.tsx`, `ribbonMath.ts` |
| Drag reach | pointer target clamped to **0.995 × 4.2 = 4.179** from the anchor (`clampLength`) | `interaction.ts` |

## 3. How the baseline prevents extension
Two independent mechanisms: (1) rope joints are hard max-distance constraints at 0.7 per link; (2) the kinematic drag target is clamped radially to 4.179 (`state.point … clampLength(0, ROPE_LENGTH * .995)`). A dragged card can therefore never extend the strap, and the clamp sits *below* the rest reach (see §4), so a pull never even reaches the rest length. For elasticity both must be replaced (hard limit raised to a safety limit; pointer clamp replaced by a progressive mapping), and the kinematic card cannot be loaded by spring forces — so pointer resistance has to be a mapping (implemented), not a force.

## 4. Measured baseline (same harness later used for every variant)
Lengths must not be treated as interchangeable:
| Quantity | Value |
| --- | --- |
| Nominal rope length (sum of link limits) | 4.200 |
| **Actual equilibrium pin reach under gravity** | **4.2671** (1.6 % beyond nominal: soft-joint sag) |
| **Rendered ribbon centreline length at rest** | **4.3021** (includes the 0.035 clip offset and curve) |
| Card rest position | (0, −0.457, 0) |
| Maximum pull reach (horizontal / diagonal / vertical) | 4.179 each (extension −0.5 %: clamped *below* rest) |
| Horizontal max card position | (3.063, 0.975) |
| Diagonal max card position | (2.731, 0.895, 0.538) |
| Release from max horizontal pull: peak speed | 6.459 u/s |
| …overshoot below rest reach | 0.102 |
| …reach crossings of rest (±0.03) | 4 |
| …settle time (reach within 0.05 and speed < 0.08 for 0.5 s) | 377 frames = 6.28 s |
| Worst local ribbon twist during the session | 0.0595 rad |
Because actual rest reach (4.267) differs from nominal (4.2), the elastic design reproduces **4.2671 as the equilibrium** (preload) so the accepted rest pose is unchanged.

## 5. Baseline performance (`evidence/task-002b/baseline/performance.json`)
Rest: p50 16.7 / p99 17.1 / max 17.5 ms. ~20 s continuous dragging: p50 16.7 / p99 17.3 / max 17.6 ms. JS heap after forced GC: −1.17 MB (no growth). 10 draw calls, 3,902 triangles. Rapier step mean 0.117 ms (per 1/60 step); ribbon update ≈ 0.3 ms. These are `requestAnimationFrame` deltas (60 Hz compositor-paced): they show 60 fps is sustained, not spare headroom.

## 6. Caveats recorded at baseline
- The harness's first release metrics wrongly referenced the nominal 4.2 as "rest"; they were corrected to the measured 4.267 before the baseline was re-run (the stored baseline is the corrected run).
- The probe `speed` reads ~0.001 at rest in this rigid configuration. (In elastic mode the engine reports ~0.06 at rest: one gravity step before the next spring impulse; see the implementation report.)
- Phase 1 forced software rendering (3.4 fps); none of these numbers is comparable to it.
