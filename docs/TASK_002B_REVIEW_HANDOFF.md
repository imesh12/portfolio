# TASK 002B — Independent review handoff

Final approval is the project owner's and the independent reviewer's. Nothing here claims visual approval, and Phase 1 is **not** declared approved.

## Run it
```
pnpm dev                                   # http://127.0.0.1:5173 (default = elastic medium)
#  dev-only query flags (compiled out of production, validated and clamped):
#    ?elastic=0|1  ?preset=firm|medium|soft  ?ek= ?ec= ?emax= ?ep= ?enarrow= ?etex=0|1
#    ?inspect (probes)  ?camz=17 (wide view)  ?bodies= ?rope=  ?tk= ?tc=
pnpm build && pnpm preview                 # production behaviour
npx playwright test --workers=1            # main suite (needs Edge; real GPU by default, SOFTWARE_GL=1 forces software)
npx playwright test -c playwright.prod.config.ts   # production smoke test (build first)
# opt-in harnesses (write only to the folder you name; never to existing evidence):
OUT=<folder> VARIANTS="medium:preset=medium,compat:elastic=0" npx playwright test elastic-measure
EVIDENCE=1 EVIDENCE_DIR=<folder> npx playwright test elastic-evidence
PERF=1 PERF_OUT=<file> npx playwright test perf
```
Output locations are env-controlled (`PW_JSON`, `EVIDENCE_DIR`); run Playwright with `--output=<scratch>` if you do not want `test-results/` touched. **Use one worker** (see "Environment" below).

## Read first
`docs/TASK_002B_BASELINE_ANALYSIS.md` → `TASK_002B_IMPLEMENTATION_REPORT.md` (§3–§5, §9, §13) → `TASK_002B_VALIDATION_REPORT.md` (esp. §3 and §5).

## Source to inspect
| File | What to check |
| --- | --- |
| `src/badge/elasticMath.ts` | `tension` (tension-only, progressive quadratic, `tanh` saturation), `extensionFor` (inverse), `naturalLengths` (preload), `stableStiffness`, `tangentStiffness`, `mapReach` (pointer mapping: identity to the knee, slope 1 there, saturating) |
| `src/badge/elastic.ts` → `useElasticStrap` | Jacobi update from start-of-step velocities; segment force + stability-clamped damper; last-node impulse on the **card at the pin**; end-to-end damper and its tension-only cap; skipping fixed/kinematic ends; non-finite guards; DEV-only diagnostics |
| `src/badge/config.ts` (elasticity block) | presets; dev override parsing and clamping (`devClamped`); `TIMESTEP`; k cap iteration against the stability bound; `SEG_REST`/`REST_REACH`/`SEG_NATURAL` (preload to the accepted pose); `HARD_REACH`, `DRAG_REACH` |
| `src/badge/interaction.ts` | replacement of the old `clampLength(0, 0.995 L)` by `dragReach`; dt-aware velocity filter (`VEL_TAU`); probe fields |
| `src/badge/Ribbon.tsx` | strain → width contraction (edge factor), material-coordinate UV (`texScale`), diagnostics (`vEnd`, `vMonotone`, `vStepRatio`) |
| `src/badge/torsion.ts` | 60 Hz frame-solve cadence with per-step torque (`countdown`) |
| `src/badge/BadgeRig.tsx`, `BadgeViewport.tsx` | hard per-segment limit `SEG_MAX`; initial spacing `SEG_REST`; `timeStep={TIMESTEP}` |

## Tests to inspect
`tests/elasticMath.unit.spec.ts` (law, preload, series consistency, mapping); `tests/elastic.spec.ts` E1–E20; `tests/compat.spec.ts` C0–C7 (the original strict TASK 002 assertions, run with `?elastic=0`); adapted tests in `tests/badge.spec.ts` (each adaptation is commented; R6 was rewritten, see validation report §3); `tests/prod.spec.ts` P1–P4; mobile `11b`.

## Questions for the reviewer / owner
1. **Recoil energy.** In the reviewed video frames a ~30 % pull released at the default preset throws the card up toward the anchor (tilted ~50°, top reaching the frame edge) within ~0.4 s. Is that the intended "premium" feel, or too lively? Handles: `preset=firm`, `ec` (damping), `emax`, `ep`.
2. **Preset choice.** Medium is provisional (stable and clear), the three presets are close in stability metrics; the pick is subjective.
3. **1/240 s step.** Required for stability of realistic stiffness with 0.05-mass nodes; costs ~0.2–0.43 ms/frame of physics. Acceptable for the target devices?
4. **Material texture mapping** (uniform strain) vs the accepted distance mapping: print stretches ~25 % at 30 % extension. Acceptable?
5. **Pre-existing held-twist edge case** (`evidence/task-002b/recovery/pre-existing-minus-pi-held-twist.md`): decide whether to schedule a fix.

## Manual checks still required
Feel on your real GPU/DPR; mobile hardware (only Pixel 7 emulation with CDP touch); other browsers; watch `evidence/task-002b/recovery/motion/elastic-interaction.webm` (I reviewed only extracted frames, not full-rate motion); try repeated aggressive pulls and Reset mid-recoil; verify `?elastic=0` comparison feels like the accepted TASK 002 rig.

## Environment and recovery notes (important for rerunning)
The earlier final run died with worker exit code 3221225794 (0xC0000142) on three tests. Cause found: a **stray `find.exe` I started in TASK 002 had leaked 1.64 million handles for hours**, and the same session's shell was also killed at a tool timeout while Playwright ran. After terminating that process the three tests passed. If you see 0xC0000142 again, check for leaked processes/handles first. Details: validation report §3.

## Known unverified items
Per-segment (non-uniform) strain in texture/width; behaviour on GPUs/CPUs weaker than the test machine; unmount listener removal (indirect only); full-rate video motion quality.

## Housekeeping
No Git operations, no dependency changes, no deployment. Previous reports and all earlier evidence folders are untouched (`evidence/task-002b/final/` is the earlier run; `evidence/task-002b/recovery/` is the recovery set). `meshline` remains installed and unused.
