# TASK 002 — Validation report

All results below were produced in this session on the final code unless stated. Logs: `evidence/task-002/playwright-final-run.log`, `playwright-results.json`.

## 1. Commands and results
| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | pass (0 errors) |
| `npx eslint .` | pass (0 problems) |
| `pnpm build` | pass; JS 3,427.59 kB (1,177.96 kB gzip), was 3,421 kB. Single chunk (Vite size warning, unchanged) |
| `npx playwright test` (final run) | **31 passed, 0 failed, 6 skipped** (2.9 min). Skipped = opt-in measurement harnesses (`capture`, `compare-bodies`, `perf`, `evidence` ×3) |
Environment: headless Microsoft Edge 158, **AMD Radeon Vega 8 via ANGLE/D3D11** (`playwright.config.ts`; `SOFTWARE_GL=1` forces SwiftShader). Node 24.19.0, pnpm 11.22.0. No dependency was changed (`package.json`, `pnpm-lock.yaml` untouched).

## 2. Test inventory
**Preserved Phase 1 scenarios (10)** in `tests/badge.spec.ts` / `mobile.spec.ts`, with justified edits: the card is now `bodies.at(-1)` instead of hard-coded index 4 (body count is configurable); the rope-link check uses the probe's `link` instead of 0.78; test 6–8 flips via keyboard but now waits for the *physical* turn (the flip toggles the torsion equilibrium instead of snapping 180°) and additionally asserts exactly one half twist; test 9 also asserts twist history reset; test 12 also covers `lostpointercapture`; screenshots go to `evidence/task-002/after/`. No assertion was loosened to pass.
**Root-cause regression tests (new)**
- `ribbon.unit.spec.ts` (10 tests, pure math, no browser): finite/unit/orthogonal frames; **zero twist at rest**; bending adds < 0.05 rad local twist; twist is continuous and tracks two real turns (physical twisting still possible); **a 180° rotation yields one half twist, not several turns**; linear distribution in arc length; uniform arc-length spacing (±10 %); degenerate and hairpin input never NaN; reset clears history; no retained allocation (forced GC, < 1 MB over 20 000 updates).
- `badge.spec.ts` R1 (no twist at rest), **R2 (after 3 aggressive sweeps |twist| ≤ π+0.15, render = physics twist, local twist < 0.12; baseline was −23.4)**, R3 (finite buffers, constant width ±1e-4, end residual < 0.08, local twist < 0.25 over 48 sampled frames of sustained dragging), R4 (large horizontal / diagonal drags: displacement ≥ 2.0 (≥ 1.2 for down-diagonal, steep pulls on a taut strap have less lateral reach), strap at 97–102 % of full length, recovers to rest ±0.5), R5 (resize mid-drag), **R6 (physics torsion vs rendered twist < 0.1 rad in held bent poses)**.
**Lifecycle (new):** L1 hidden tab pauses frames and physics steps and resumes; L2 offscreen stage pauses and resumes; L3 six remount cycles + drag, GPU geometries/textures stay bounded (< 40); L4 WebGL unavailable → static poster; L5 context loss → static poster.
**Not covered:** unmount cleanup is exercised only indirectly (L3: no errors, drag still works after remounts; listener removal is not directly asserted); real touch hardware (mobile is Pixel 7 emulation with CDP touch); other GPUs; production-build behaviour in a browser (tests use the dev server because the diagnostics probe is DEV-only).

## 3. Honest record of failures during development
- First complete run of the new suite: 27 passed, 3 failed, 2 skipped — all **test defects**, fixed: R4 minimum displacement for the down-left diagonal was a bad guess (replaced by a reasoned threshold plus a stronger ≥ 97 % reach assertion), L2 precondition wrong (stage still partly on screen / still offscreen on resume), L4 locator matched two elements. The allocation test initially failed because GC was not exposed (now enabled via `--expose-gc`, and the test asserts it).
- **Mutation checks:** reintroducing the old mismatch (12 samples, pin at 1.89) made R6 fail (0.318 rad vs 0.1 limit); the first draft of R6 passed even with the mutation and was rewritten before being accepted.
- **Product bugs found by looking at screenshots/measurements, not by assertions:** strap lettering mirrored; yaw Euler ambiguity corrupting the back-face drag (twist −7 at yaw 0.24); physics/render twist mismatch (up to 0.7 rad); evidence script reusing a prior pose (a "90°" shot that was 180°).
- **Evidence incident:** my runs overwrote Phase 1's `evidence/phase-01/playwright-results.json` (reporter path). The original (10 passed) could not be restored; the overwritten file was moved to `evidence/task-002/misplaced-overwrote-phase01-playwright-results.json` and a note was added in `evidence/phase-01/`. Phase 1 screenshots and `playwright-run.log` are intact. Reporter now writes under `task-002/`.
- A bulk `rm` of `evidence/task-002/body-count/*` was blocked by Claude Code's safety check and I did not circumvent it; it was unnecessary (the harness overwrites its outputs).

## 4. Automated results vs manual observations
**Automated (assertions / measurements):** everything in §1–2, `shot-measurements.json`, `performance.json`, `body-count/*.json`, the before/after twist table.
**Manual (my reading of screenshots, not assertions):** strap reads as one continuous ribbon; lettering legible and un-mirrored on both faces; strap enters the swivel loop at matching width (`after/02`, `03`, 2× close-ups); a single gentle half twist on the back face (`08b`, `09c`); frame overlay shows tangent/width/normal axes sensible (`13`). **Not reviewed by me:** `interaction.webm` (motion), subjective realism vs the references, feel of damping/settle time.

## 5. Performance statement
Measured on one integrated GPU in headless Edge only (see implementation report §5). 60 fps was sustained with p99 frame time 17.2–17.3 ms. This is **not** a claim about other hardware, higher DPR, or real mobile devices, and rAF pacing at 60 Hz hides headroom.
