# TASK 002B — Implementation report: elastic lanyard

Status: implemented and validated; **ready for independent technical review. Not approved.** Final feel and visual acceptance belong to the project owner.

## 1. Summary
The strap now behaves like a progressive elastic band: it stretches when pulled past its rest length (to ~30–32 % of the nominal 4.2 with the default *medium* preset), resists progressively, hard-limits short of 35 %, and on release contracts by physics alone, overshooting once and settling. The accepted TASK 002 behaviour is preserved: with the default preset the rest pose is identical to the accepted one (card y −0.456 vs −0.457; pin reach 4.266 vs 4.267; ribbon length 4.301 vs 4.302), local ribbon twist is unchanged (≤ 0.058 rad), and a non-elastic compatibility mode (`?elastic=0`, dev builds) reproduces the baseline numerically (release peak speed 6.465 vs 6.459).

## 2. Architecture selection (task §9)
**Chosen: Approach B — custom tension-only spring impulses, applied in the fixed-step callback** (`src/badge/elastic.ts`, pure law in `elasticMath.ts`).
**Rejected: Approach A — Rapier `JointData.spring` / `useSpringJoint`** (present in the installed 0.12.0). Reasons: it is a spring toward a rest length, i.e. restoring in *both* directions, so slack segments would be pushed apart like a rod (the opposite of fabric); it has no tension-only mode, no progressive response, no force saturation, and no per-step diagnostics. **Honesty note:** I attempted a headless two-body test of the compression behaviour, but the Rapier wasm panicked (`unreachable`) in a plain Node harness for reasons I did not diagnose (the app runs fine in the browser), so the compression claim rests on the joint's documented semantics, not on my own experiment. No second physics engine was introduced; the rope joints remain as hard safety limits.

## 3. Equations
Per segment between nodes A (nearer the anchor) and B, natural length *l₀*, extension *x = |pB − pA| − l₀*, unit axis *n*:
- Slack (*x ≤ 0*): no force at all (no compression, no damping).
- Taut: raw *r(x) = k·x·(1 + p·x/x_ref)* (tangent stiffness *k(1 + 2p x/x_ref)*, progressive), smooth saturation *T(x) = T_max·tanh(r/T_max)* (no kink; force can never exceed T_max = 450).
- Segment force *F = clamp₀…Tmax( T(x) + c_seg·(vB − vA)·n )*, with *c_seg* clamped each step to *½ m_eff/dt* so the explicit damper cannot reverse relative velocity. Net force is never negative: the band cannot push.
- Impulse *j = F·dt*, applied *+j n* to A and *−j n* to B (skipped for fixed/kinematic ends). All segments use velocities sampled at the **start** of the step (Jacobi update): an earlier Gauss-Seidel write-back fed each segment's own impulse into its neighbour's damper (spurious 3 u/s relative velocity, ≈9 N of fake damping, rest pose shortened) — found and fixed during development.
- The last node is rigidly pinned to the 0.68 card, so the last segment's impulse is applied **to the card at the pin point** (`applyImpulseAtPoint`), not to the 0.05 node (applying it to the light node defeated the joint solver at a 14:1 mass ratio).
- **Whole-strap damper:** light rope nodes cannot carry a stable per-segment dashpot strong enough to damp the slow bounce mode, so a Kelvin–Voigt damper acts end to end: *F_d = C_total·d(reach)/dt*, only while the strap is stretched beyond its rest reach, limited to 0.9·m_lump|v| per step, and when contracting never exceeding the last segment's tension (damping may reduce the pull, never turn it into a push).

## 4. Fixed-timestep implementation and the stability finding
All impulses are applied in `useBeforePhysicsStep` with `world.timestep`; nothing runs from the render loop; interpolation is unchanged. **Elastic mode uses a 1/240 s step** (compatibility mode keeps 1/60). Reason, from analysis and confirmed by failure: the 0.05-mass rope nodes limit the explicit-integration stiffness to *k < (factor/dt)²·m/4* (omega_max = 2√(k/m), stable for omega·dt < 2). A realistic segment stiffness (~350) is unstable at 1/60 and 1/120. My first progressive law *k x(1 + p (x/x_ref)²)* additionally had a tangent stiffness of ≈2× at rest and ≈11× at the limit, which put even the rest state beyond the bound (the strap never settled, tensions saturated). Fixes: quadratic progressive law (bounded tangent stiffness), config-time cap `k_seg ≤ bound / (1 + 2p·x_hard/x_ref)` found by fixed-point iteration, a per-step guard using the dt actually received (the first engine steps run at the default 1/60), and 1/240. The torsion frame solve (64 samples) still runs at its accepted 60 Hz cadence; its torque is applied every step. The release-velocity low-pass was made time-constant based (τ = 38.7 ms, identical to the accepted 0.35-per-step filter at 1/60).

## 5. Rest-length definitions (task §11 — these are different quantities)
| Quantity | Value |
| --- | --- |
| Nominal length (extension ratios refer to this) | 4.200 |
| Measured equilibrium pin reach under gravity (baseline *and* elastic) | 4.2671 |
| Sum of equilibrium segment lengths (design) | 6 × 0.71118 = 4.2671 |
| Unstretched (natural) material length, medium | 3.880 (segments 0.640 … 0.654: gravity preload extension 0.057–0.071 per segment) |
| Rendered ribbon centreline at rest | 4.3021 (adds the 0.035 clip offset) |
| Hard joint limit per segment / total | 0.945 / 5.67 (4.2 × 1.35 for medium) |
| Pointer-mapping asymptote ("operating" maximum) | 0.98 × hard = 5.557 |
Preload: each segment's natural length is *equilibrium length − x(static tension)*, with static tension = g(m_card + m_rope·(segments below)) = 39.2 … 29.2, so the strap rests exactly where the accepted pose was (no sag from the spring). Verified live: tensions 39.1 → 29.1 at rest, every segment 0.7111.

## 6. Kinematic drag resistance (task §13)
A kinematic card cannot be moved by spring forces, so resistance while held is a **pointer-to-target mapping**, not a claim about spring force: the radial anchor→pin distance *r* of the pointer target is mapped by *r′ = r* up to the rest reach, then *r′ = base + extra·tanh((r − base)/extra)* (slope exactly 1 at the knee: no discontinuity, responsive at first; saturating; never past 0.98 × hard limit). Grab offset, smooth follow filter (30 s⁻¹), yaw clamp ±1.1π, swing-twist decomposition, pointer capture/cancel/lost-capture/blur, mouse and touch are unchanged. Compatibility mode uses `extra = 0` (the original 0.995·L clamp). Meanwhile the *springs* are visibly working during the hold (tension rises 60 → 250 across the pull, measured) and are what drives the recoil on release.

## 7. Release and recoil
On release the card returns to dynamic with the existing filtered momentum (clamps 7 u/s, 6 rad/s). Stored tension contracts the strap; overshoot and the secondary bounce emerge from the springs, damping and gravity; there is no tween or CSS. Torsion/front-back equilibrium logic is untouched.

## 8. Final configuration (centralised in `config.ts`, `ELASTIC`)
| Parameter | firm | **medium (default)** | soft |
| --- | --- | --- | --- |
| Max total extension (ratio of 4.2) | 0.15 | **0.35** | 0.50 |
| K_total (whole-strap stiffness) | 85 | **60** | 35 |
| Per-segment k = N·K_total, after stability cap | 395 (capped from 510) | **348** (capped from 360) | 210 |
| C_total (end-to-end damping) | 4.5 | **3.0** | 2.0 |
| Progressive p | 1.5 | **2.0** | 2.5 |
| Width contraction at max extension | 12 % | **12 %** (smooth, 0 near anchor/clip) | 12 % |
| T_max / max impulse per step | 450 / 1.875 (= T_max·dt) | | |
| Timestep | 1/240 | | |
Series consistency: per-segment stiffness is *K_total × N*, so changing the segment count does not soften the band (unit-tested for 3/6/9 segments). Values were derived from the weights (39.2 total, 0.98 × 40), the explicit-stability bound and the target feel, then tuned by measurement; they are **provisional** (see §13). Dev-only overrides (validated and clamped; compiled out of production): `?elastic=0|1`, `preset=firm|medium|soft`, `ek` (5–150), `ec` (0–12), `emax` (0.05–0.8), `ep` (0–8), `enarrow` (0–0.3), `etex=0|1`.

## 9. Before/after physics comparison (same harness, same scenarios; `evidence/task-002b/experiments/first/*.json`)
| | baseline/compat | firm | **medium** | soft |
| --- | --- | --- | --- | --- |
| Rest pin reach / ribbon length | 4.267 / 4.302 | 4.266 / 4.301 | **4.266 / 4.301** | 4.265 / 4.300 |
| Card rest y | −0.457 | −0.456 | **−0.456** | −0.455 |
| Max pull extension (H / V / D, vs 4.2) | −0.5 % | 12.7 / 12.7 / 12.7 % | **29.7 / 30.7 / 31.9 %** | 37.3 / 39.9 / 44.2 % |
| Max rendered ribbon length (H pull) | 4.27 | 4.77 | **5.49** | 5.80 |
| Max tension / max pin reach / max segment stretch (len/natural) | — | 197 / 4.74 / 1.22 | **275 / 5.54 / 1.44** | 277 / 6.06 / 1.66 |
| Release peak speed | 6.46 | 6.52 | **9.11** | 10.83 |
| Overshoot below rest reach | 0.10 | 0.18 | **0.43** | 0.77 |
| Rest crossings (±0.03) | 4 | 7 | **7** | 7 |
| Time to settle (reach ±0.05, speed < 0.08) | 6.38 s | 7.33 s | **6.35 s** | 6.97 s |
| Worst local ribbon twist | 0.060 | 0.152 | **0.058** | 0.153 |
| Min width during pull (design 0.27) | 0.27 | 0.2435 | **0.2414** | 0.2447 |
| Physics step mean (ms; step is 1/60 vs 1/240) | 0.109 | 0.059 | **0.054** | 0.053 |
| Elastic solver per step (ms) | — | 0.035 | **0.027** | 0.029 |
| All values finite | yes | yes | **yes** | yes |
Amplitude of the reach oscillation decays fast (medium: 0.97 → 0.06 → 0.00 over successive seconds; see `experiments/release-reach-vs-time.svg`); the ~6 s "settle" is mostly the lateral pendulum. **Selection:** medium — stable, finite, bounded (peak tension 275 < 450), with the clearest stretch/recoil without the soft preset's longer excursion (soft extends 37–44 % of the 35–50 % allowed and overshoots 0.77). Because the numbers across presets are similar in stability, the choice between them is subjective. **Observed, not fully explained:** the worst local twist in firm and soft is ~0.152 (both, to 3 digits); it stays within the 0.25 test limit and is a transient at release, but I did not isolate its cause.

## 10. Ribbon behaviour under stretch (accepted TASK 002 architecture retained)
Control points are the actual physical node positions, so the rendered ribbon lengthens with the physics (5.49 at 30 %); frames, arc-length sampling, twist tracking, two layers, preallocated buffers and end alignment are unchanged (end residual 0 rad in every captured state).
**Width:** optional narrowing implemented: width·(1 − 0.12·s(strain)·edge(u)) with smoothstep on strain and an edge factor that is 0 at the anchor and clip and reaches 1 from 15 % inwards; measured 0.241 minimum (−10.6 %) at ~30 % extension, exactly 0.27 at both ends and at rest.
**Texture:** compared distance-based mapping (accepted TASK 002) against **material-coordinate** mapping (`v = −arc/(TILE·(1 + strain))`), same stretched pose (`evidence/task-002b/experiments/texture/`). With distance mapping the print slides along the band (different letters sit at the clamp than at rest); with material mapping the same letters stay by the clamp and the lettering stretches with the band, edge piping continuous, both faces readable. **Material mapping kept as default** (identical to the accepted mapping at rest). Strain is taken as uniform along the strap (an approximation: per-segment strain differs slightly).

## 11. Torsion compatibility
Torsion constants and logic unchanged. Measured with the elastic strap: worst local twist 0.058 (medium), 4 repeated stretched sweeps + 3 horizontal sweeps leave |twist| ≤ π+0.15 with render and physics agreeing within 0.15 (test E14). I did not change torsion stiffness; no measurement showed a need.

## 12. Files
Created: `src/badge/elasticMath.ts`, `src/badge/elastic.ts`; tests `elasticMath.unit`, `elastic`, `compat`, `elastic-measure` (harness), `elastic-evidence` (harness), `helpers.ts`, `prod.spec.ts`, `playwright.prod.config.ts`. Modified: `config.ts` (elasticity block, presets, timestep, rest/hard reach), `BadgeRig.tsx` (hard limit SEG_MAX, SEG_REST spacing, elastic hook), `interaction.ts` (progressive reach mapping, dt-aware velocity filter, probe fields), `torsion.ts` (60 Hz frame cadence), `Ribbon.tsx` (width contraction, material UV, diagnostics), `BadgeViewport.tsx` (TIMESTEP), existing tests (adapted, §validation), `playwright.config.ts`, `perf.spec.ts`. `ribbonMath.ts`, `BadgeModel.tsx`, artwork, `App.tsx` unchanged.

## 13. Remaining limitations / owner decisions
- **Recoil energy.** In the reviewed video frames, ~0.4 s after releasing a ~30 % pull the card is thrown up toward the anchor, rotated ~50° with its top touching the frame edge, then swings back to centre by ~0.9 s. That is a strong snap. If it feels too lively: `?preset=firm` (less travel), higher `ec`, or a lower `emax`; these are the intended tuning handles. I cannot judge the "premium" feel.
- Constants are provisional (derived + measured, not swept). Overshoot/oscillation numbers are for one scenario (maximum horizontal pull).
- The hard joint limit is soft under violent pulling: summed segment length reached 1.046 × the hard total (5.93 vs 5.67) in the stress test, while the pin reach (the visible limit) stayed within 1 %.
- Uniform-strain texture/width model; per-segment strain differs slightly.
- 1/240 s stepping costs ~0.2–0.43 ms per frame of physics (vs 0.11–0.12 baseline): fine on the test GPU, unmeasured on weaker CPUs/mobiles.
- Pre-existing, unrelated: clicking Reset while the pointer is still pressed leaves the new badge on its back face (identical in compat mode); not reachable with a single mouse; not fixed here.
- Hardware measurements cover one integrated GPU in Edge only.
