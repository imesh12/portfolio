# TASK 002 — Baseline analysis (Phase 1 code, before any TASK 002 change)

Captured with `tests/capture.spec.ts` (`OUT=baseline`) against the unmodified Phase 1 source. Evidence: `evidence/task-002/baseline/` (screenshots + `measurements.json`).

## Environment
Headless Microsoft Edge 158 on Windows 10. **Renderer: ANGLE (AMD Radeon(TM) Vega 8 Graphics, Direct3D11) — a real GPU.** Phase 1's Playwright config forced SwiftShader, which is why it measured 3.4 fps. This config now launches with `--use-angle=d3d11` (set `SOFTWARE_GL=1` to force software).
Measured baseline rendering rate: **59.97 fps** over 3 s in headless Edge (this is `requestAnimationFrame`-paced, so 60 means "keeps up with the 60 Hz display", not headroom).

## Reference screenshots
The files were not in the project; they were found in `C:\Users\cs_in\Downloads\` (`our.png`, `nelson1.png`, `nelson2.png`) and read from there. They were not copied (they contain a third party's photo/identity).
- `our.png`: a vertical chain of ~4 evenly spaced full twists above the clip, strap projected narrow, printing unreadable.
- `nelson1/2.png`: wide continuous strap (≈15 % of card width), long straight/curved run, orange piping, readable lettering along the length, card rotated in-plane, not repeatedly twisted.

## Parameters read from source
| Item | Baseline value | Source |
| --- | --- | --- |
| Dynamic rope bodies | 3 (+1 fixed anchor) | `BadgeRig.tsx` |
| Rope joint length | 0.78 each (`useRopeJoint`, max-distance) | `BadgeRig.tsx`, `interaction.ts: LINK` |
| Total nominal rope length | 2.34 (anchor to clip pin) | 3 × 0.78 |
| Anchor | (0, 3.84, 0), fixed, offscreen at camera z=11 (visible half-height 2.44) | `interaction.ts: ANCHOR` |
| Gravity | [0, −40, 0] | `BadgeViewport.tsx` |
| Rope body damping | linear 1.65, angular 2 | `BadgeRig.tsx` |
| Card damping | linear 1.45, angular 2.5 | `BadgeRig.tsx` |
| Rope body mass | 0.22 each (0.66 total) | `BadgeRig.tsx` |
| Card collider / mass | cuboid half-extents .97 × 1.42 × .03, mass 0.68 | `BadgeRig.tsx` |
| Card attachment | spherical joint, rope end ↔ card-local (0, 1.89, 0) | `BadgeRig.tsx` |
| Timestep / interpolation | 1/60 fixed, interpolate on | `BadgeViewport.tsx` |
| Solver iterations | library default (not set) | — |
| Camera | perspective z=11, fov 25 (Phase 1 moved it from Vercel's 13) | `BadgeViewport.tsx` |
| Ribbon samples | 32 segments (33 stations) | `Ribbon.tsx: STEPS` |
| Ribbon width / thickness | 0.19 world units (9.8 % of 1.94 card width) / 0 (single sheet, DoubleSide) | `Ribbon.tsx` |
| UV | u 0→1 across; v = i/32 × 4 (4 repeats over whole strap, by curve parameter t, not arc length) | `Ribbon.tsx` |
| Strap texture | 96×256 canvas, text "FORM / LAB", same texture mirrored on the back | `Ribbon.tsx` |
| Pointer-to-world | ray from camera through the DOM button rect onto a plane through the card, normal = camera direction | `interaction.ts` |
| Drag rotation | yaw = grab yaw + dx × (7 / canvasHeight) ≈ 0.011 rad/px, **no clamp**; pitch ×0.25, clamp ±0.95 | `interaction.ts` |
| Drag range | x clamped to ±1.6 × aspect, y to [−0.9, 1.1], then clamped to rope reach (2.34 from anchor) | `interaction.ts` |
| Release | velocity clamp 4.5 u/s, only if last move < 140 ms old | `interaction.ts` |

## Measured baseline behaviour (`measurements.json`)
| State | card yaw (rad) | ribbon twist (rad) |
| --- | --- | --- |
| Rest | −0.160 | +0.160 |
| Held 300 px horizontal drag | −3.029 | **−3.327** |
| After release, settled | −3.004 | −3.279 |
| Held large diagonal drag | 2.915 | **−9.226** |
| After release, settled | 2.452 | −8.734 |
| After three horizontal sweeps (+700, −300, +650 px), settled | −1.750 | **−23.383** |
| Same, 600 frames later | −1.750 | −23.383 (**does not decay**) |

Close-up `06-after-multi-sweep-closeup-top.png` reproduces the user's `our.png` defect (chain of pinched twists).

## Observations feeding the root-cause investigation
See `TASK_002_IMPLEMENTATION_REPORT.md` for the conclusion. Two source-level facts noted here before any change:
1. Twist is an unbounded, continuous angle that is only a read-out of the card's yaw; nothing in the physics resists it.
2. `Ribbon.tsx` computes the clip endpoint with `card.current.localToWorld(...)`, which uses the group's `matrixWorld` as of the **previous** render, whereas the rope bodies use `getWorldPosition` (which refreshes the matrix).
