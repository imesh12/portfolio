# Note (added during TASK 002)

`playwright-results.json` that originally lived here (the JSON reporter output of the Phase 1 run: 10 tests passed) was
**overwritten by accident** by TASK 002 test runs, because `playwright.config.ts` still pointed its JSON reporter here.
The overwritten file was moved to `evidence/task-002/misplaced-overwrote-phase01-playwright-results.json` (it contains TASK 002 output, not Phase 1).
The original Phase 1 JSON could not be restored. The Phase 1 run log `playwright-run.log` (10 passed, 3.4 fps on software GL) and all Phase 1 screenshots are unchanged.
The reporter now writes to `evidence/task-002/playwright-results.json`.
