# TASK 002B — Validation report

Authoritative final results are in `evidence/task-002b/recovery/` (the interrupted run's files at `evidence/task-002b/` are kept but are **not** authoritative). Automated results and manual observations are kept separate (§6). Nothing here is owner approval.

## 1. Final results (final code and final tests)
| Check | Result | Evidence |
| --- | --- | --- |
| `npx tsc --noEmit` | **pass**, 0 errors | `recovery/typecheck-lint-build.log` |
| `npx eslint .` | **pass**, 0 problems | same |
| `pnpm build` | **pass**; JS 3,431.97 kB (1,179.87 kB gzip) vs 3,421 kB at TASK 002 (+0.3 %); single chunk (existing Vite size warning) | same |
| `npx playwright test --workers=1` | **68 passed, 0 failed, 0 flaky, 8 skipped**, 8.0 min, exit 0 | `recovery/playwright-final-run-3.log`, `playwright-results-final-3.json` |
| Production smoke (`playwright.prod.config.ts`, `vite preview`) | **4 passed / 0 failed** | `recovery/playwright-prod-run.log`, `playwright-prod-results-final.json` |
| Production bundle check | no `__badge/__elastic/__ribbon/__perf/__physicsMs/inspect` strings; dev override helper compiled to identity (`(e,t)=>t`), `materialTexture` constant | grep of `dist/assets/*.js` |
The 8 skipped tests are the opt-in measurement harnesses (`capture`, `compare-bodies`, `perf`, 2 × `elastic-evidence`, 3 × legacy TASK 002 `evidence`); they were run separately where needed. Environment: headless Microsoft Edge 158, AMD Radeon Vega 8 (ANGLE/D3D11), Node 24.19.0, pnpm 11.22.0, one worker. No dependency changed.
Test inventory: 76 registered = 68 run + 8 opt-in. The **68 = the 31 TASK 002 tests (all retained: `badge.spec` 20, `ribbon.unit` 10, `mobile` 1; assertions adapted only where fixed rope length is now intentionally different, see §3) + 37 new** (`elastic.spec` 20, `elasticMath.unit` 8, `compat.spec` 8, mobile `11b` 1).

## 2. Coverage of the 20 requested elastic tests
| # | Requirement | Test(s) |
| --- | --- | --- |
| 1 | Stable resting equilibrium | E1 (pin reach ±0.02 of 4.2671, card y, designed tension profile 39→29, no slack) |
| 2 | Extension beyond nominal | E2, E8–E10 |
| 3 | Maximum extension safety limit | E3 (pin reach < 1.01 × hard limit; summed chain < 1.08 ×), E7 |
| 4 | Progressive restoring tension | E4 (tension 60→250 monotone; reach per pixel drops > 40 %) + `elasticMath.unit` |
| 5 | Contraction after release | E5 |
| 6 | Overshoot and settling | E6 (overshoot 0.05–1.6, 2–20 crossings, decays, settled in 11 s, peak speed < 20) |
| 7 | Repeated maximum pulls | E7 (10 pulls; tension ≤ 450, impulse ≤ Tmax·dt, recovers) |
| 8–10 | Horizontal / diagonal / vertical | E8, E9, E10 |
| 11 | Width and geometry | E11 (width ≤ 0.2705 at ends, ≥ 0.88·0.27, finite, end residual < 0.08, local twist < 0.25) |
| 12 | Texture continuity | E12 (v monotone, even spacing < 2 %, material coordinate at the clip unchanged by stretch within 2 %) |
| 13 | Connector alignment | E13 (end residual < 0.08 through recoil), R3 |
| 14 | No excessive torsion | E14, R2, R6, C6 |
| 15 | Reset during extension | E15 (reset pressed immediately after release, mid-recoil) |
| 16 | Pointer cancellation while stretched | E16 |
| 17 | Mobile | mobile 11 and 11b (touch stretch beyond rest, recoil to rest ±0.08) |
| 18 | Finite positions, velocities, forces | E17, E7, E3 |
| 19 | Non-elastic compatibility | `compat.spec` C0–C7 (original strict assertions, `?elastic=0`) |
| 20 | Rendering lifecycle | L1–L5, E19, C7 |
Also: `elasticMath.unit` proves tension-only, continuity at 0, saturation, series consistency (3/6/9 segments), stability-bound scaling, pointer-map properties.

## 3. History of failures and what they were (nothing hidden)
1. **Interrupted run (earlier session).** 66 passed, 3 failed with worker exit **0xC0000142**, 4 not run. Cause found: a stray `find.exe` I started in TASK 002 (`find / -maxdepth 6 …`, later "stopped" but never terminated) had **leaked 1,637,295 handles** for hours, and that session's shell was also killed at a tool timeout while Playwright ran (exit 137). After terminating it the same files passed (rerun A: mobile 2/2; `recovery/rerun-a.log`). I treat this as environmental, supported (not proven) by the successful reruns.
2. **Full run 1 (recovery): 67 passed, 1 failed — R6.** Not a product bug: (a) the test read physics and render twist in two browser calls (skew), and (b) more fundamentally `drag(…, 40, true)` *released* the card, so it measured 25 frames into the elastic recoil while twist changed by rad/s, contradicting its own "held" intent. Fixed to a truly held pose and a same-instant read. Verified: 6/6 repeats pass (`r6-repeat-results.json`), worst physics-vs-render twist 0.001 rad; **mutation check**: reintroducing the old 12-sample/pin mismatch makes R6 fail (0.129 rad vs the 0.1 limit; `r6-mutation-results.json`), so it still has teeth (the margin is modest).
3. **Full run 2 (recovery): 66 passed, 2 failed — C0, E15**, both timing tolerances in new tests, not product behaviour: C0 measured 1.067 physics steps/frame against ±0.05 (frame-pacing jitter); band changed to (0.9, 1.3), still separating 1/60 (≈1) from 1/120 (≈2) and 1/240 (≈4). E15 checked "still stretched" 3 frames after release, when the recoil had already begun; the precondition moved to the held pose and Reset is pressed immediately. 12/12 repeats pass (`c0-e15-repeat-results.json`).
4. **Full run 3 (final): 68 passed, 0 failed.**
Earlier in development (before recovery): the first elastic implementation exploded (maximum tension at the cap, card flying). Root causes found by instrumentation and fixed: unbounded tangent stiffness of the first progressive law plus the explicit-integration bound (→ quadratic law, k cap, 1/240 s), an impulse on a 0.05 node pinned to a 0.68 card (→ impulse on the card at the pin), and a Gauss-Seidel velocity write-back creating ≈9 N of spurious damping (→ Jacobi update). See the implementation report §3–4.
**Weaknesses found in my own earlier tests, now corrected:** the TASK 002 L1 "physics paused" assertion used a drag-only counter and was vacuous (now the engine-wide step counter, L1/C7/E19); R6's "held" was not held (above). The adapted assertions in `badge.spec` (reach vs `hardReach`, link ≤ `link·(1+emax)·1.05`, width ≤ 0.2705 / ≥ 0.88·0.27) are justified in comments; the original strict forms run unchanged in `compat.spec`. E3 allows the summed chain length 8 % over the hard total because Rapier's rope joint is soft under strong spring forces (observed 5.93 vs 5.67 = 1.046×; the user-visible pin reach stayed within 1 %).

## 4. Performance (same real-GPU environment; `evidence/task-002b/baseline/performance.json`, `performance/performance.json`, `performance-stress.json`)
| | baseline | final (same motion) | final stress (2.5× motion, strap stretched) |
| --- | --- | --- | --- |
| rest p50 / p99 / max (ms) | 16.7 / 17.1 / 17.5 | 16.7 / 17.3 / 17.5 | 16.7 / 17.1 / 17.4 |
| dragging p50 / p99 / max (ms) | 16.7 / 17.3 / 17.6 | 16.7 / 17.3 / 17.5 | 16.7 / 17.2 / 17.6 |
| JS heap growth over ~20 s (forced GC) | −1.17 MB | −1.22 MB | −1.20 MB |
| Rapier step mean (ms per step) | 0.117 (1/60) | 0.108 (1/240) | 0.100 (1/240) |
| elastic solver per step (ms) | — | 0.049 | 0.036 |
| peak tension / peak pin reach | — | 243 / 5.37 | 306 / 5.53 |
60 fps was sustained in all three (p99 17.1–17.3 ms; rAF-paced, so this shows no dropped frames, not spare headroom). Per rendered frame there are 4 physics steps instead of 1: ≈ 0.2–0.43 ms physics + ≈ 0.15–0.2 ms elastic solver vs ≈ 0.12 ms before (step timing is an EMA and noisy; range quoted). Memory: no growth. The performance harnesses were run before the recovery phase; the source files were not changed afterwards (only tests/docs), so they were not repeated. **Not measured:** other GPUs, higher DPR, weaker CPUs, real mobile hardware. Software rendering is not compared (it was 3.4 fps in Phase 1 and is unrelated).

## 5. Evidence map (all new evidence under `evidence/task-002b/`; nothing earlier was touched)
`baseline/` (before) · `experiments/first/` (compat/firm/medium/soft JSON + screenshots), `experiments/release-reach-vs-time.svg`, `experiments/texture/` (material vs distance UV, rest vs stretched) · `final/` (earlier run's shots: rest, 15 %, 30 %, maximum, horizontal/diagonal/vertical, shortly after release, recoil overshoot, settled, back-face stretched, wide-camera views, `shot-measurements.json`, mobile) · `performance/` · **`recovery/`**: `motion/` (re-captured full shot set + `elastic-interaction.webm` 11.9 MB + `video-marks.json` + `shot-measurements.json`), `mobile/` (mobile rest/drag/stretched), run logs and JSON for every recovery run, `pre-existing-minus-pi-held-twist.md`.
Requested shots: normal rest; ≈15 % (4.865 = 15.8 %); ≈30 % (5.462 = 30.0 %); maximum permitted (5.528 = 31.6 %, the pointer mapping's asymptote, below the 35 % hard limit); horizontal / diagonal / vertical pulls; shortly after release (**approximate**: screenshot latency lets the simulation run on); recoil overshoot (reach 4.043, 5.2 % below rest); settled; back-facing stretched (yaw −178°, strain 0.25); mobile stretched.

## 6. Automated results vs manual observations
**Automated:** everything in §1–4 and the per-shot measurements. Numerical tests establish stability, bounds, determinism of the law and consistency; they do **not** show the motion is realistic or premium.
**Manual (my reading):** stills show a continuous, wide strap that narrows modestly when stretched (−10.6 %), print attached to the same material near the clip, clamp and anchor widths unchanged, connector attached in every state. **Video:** the first video was truncated (my script copied it before the context closed); the recovered one is complete (a frame exists at 101.5 s; ffmpeg reports no warnings). I did **not** watch it at full rate: I extracted frames at fixed offsets around the recorded release (timestamps good to ≈ ±0.3 s because the video and script clocks are not synchronised): held diagonal stretch (long, taut band) → ~0.4 s after release the card is thrown toward the anchor, tilted ≈ 50° with its top at the frame edge → ~0.9 s the card is back near centre, upright, strap vertical. That shows a real stretch-and-recoil and the energy of the snap; it cannot show smoothness, frame pacing or "feel".

## 7. Remaining limitations and unverified items
Recoil is energetic at the default preset (owner to judge; handles in the review handoff); constants provisional; one overshoot scenario measured; texture/width assume uniform strain; summed chain length can exceed the hard total by ≈5 % under violent pulling; a pre-existing intermittent held-twist of ≈ −8 rad when a drag starts from −π (reproduced in compat mode, bounded, resolves on release; `recovery/pre-existing-minus-pi-held-twist.md`); in elastic mode the engine reports a ~0.06 speed at rest (one gravity step before the next spring impulse) so rest tests use < 0.1; firm and soft show a worst local twist of ≈ 0.152 at release (within limits, cause not isolated); unmount listener removal is only indirectly tested; hardware coverage is one integrated GPU in Edge.
