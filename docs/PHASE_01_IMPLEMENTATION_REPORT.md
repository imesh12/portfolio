# Phase 01 — Implementation report (Interactive 3D lanyard badge)

Status: **ready for independent review**. Not approved; approval rests with the project owner.

## 1. Recovered Codex work
See `docs/TASK_001_RECOVERY_REPORT.md`. Codex left a nearly complete badge model, rig, custom ribbon, interaction hook, page and assets, but **no `BadgeViewport` (build failed)**, 4 type errors, no tests.

## 2. Files
**Preserved unmodified:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `src/Icons.tsx`, `src/style.css`, `src/badge/interaction.ts`, `public/**`, `docs/REFERENCE_FINDINGS.md`.
**Modified:** `index.html` (title mojibake), `src/badge/BadgeRig.tsx` (ref typing cast), `src/badge/BadgeModel.tsx` (card casts shadow), `src/badge/Ribbon.tsx` (shadow, strap lettering direction, dev-only `__ribbonTwist` probe).
**Created:** `src/badge/BadgeViewport.tsx`, `playwright.config.ts`, `tests/badge.spec.ts`, `tests/mobile.spec.ts`, `docs/TASK_001_RECOVERY_REPORT.md`, this report, `evidence/phase-01/*`.
No dependencies installed, upgraded or removed. No Git operations.

## 3. Architecture
`App` (page, reset via `key`, reduced-motion, debug switch) → `BadgeViewport` (WebGL check, `Canvas`, lights, `Environment`+`Lightformer`s, shadow catcher, `Physics`) → `BadgeRig` (bodies + joints) → `BadgeModel` (card/fittings) and `Ribbon` (strap). `interaction.ts` drives dragging through a DOM `<button>` whose `clip-path` follows the projected card.

## 4. Installed versions (`pnpm ls`)
react/react-dom 19.2.9 · three 0.183.2 · @react-three/fiber 9.8.2 · drei 10.7.9 · @react-three/rapier 2.2.0 · meshline 3.3.1 (installed, unused) · vite 8.4.1 · typescript 5.9.3 · eslint 9.39.5 · @playwright/test 1.58.2 · Node 24.19.0 · pnpm 11.22.0.

## 5. Physics configuration
Gravity [0,−40,0] and fixed step 1/60 with interpolation (Vercel baseline). Fixed anchor at y=3.84 (above the visible frame). Three dynamic rope bodies (ball r=.06, mass .22, lin/ang damping 1.65/2) linked by `useRopeJoint` (max length .78 each). Card: cuboid collider .97×1.42×.03, mass .68, damping 1.45/2.5, attached by a spherical joint at its local (0,1.89,0) to the last rope body. Collision groups: ropes and card each in their own group with empty filters (no self-collision, no spurious contacts). Drag: switches the card to kinematic position-based, targets clamped to rope reach; release returns to dynamic with velocity clamped to 4.5 u/s if the last move was <140 ms old.

## 6. Ribbon geometry
Dynamic `BufferGeometry` (33 stations × 2 vertices, preallocated, indexed, `DynamicDrawUsage`). Centreline: centripetal `CatmullRomCurve3` through anchor, rope bodies and the interpolated card clip point. Frames: parallel transport from the first tangent (no frame flips). Twist: angle between transported side vector and the card's X axis at the clip, unwrapped against the previous value so multi-turn winding accumulates, distributed linearly along the length. Double-sided, repeating canvas-generated fabric texture with orange edge stitching. Scratch vectors reused; per frame only `computeVertexNormals` and buffer upload.

## 7. Asset provenance
All original, generated in-repo: `public/art/front.svg`, `back.svg`, `public/mark.svg`, strap texture drawn on a canvas at runtime, card/fittings procedural geometry. No Vercel `tag.glb`/`band.jpg`, no content from the Nelson portfolio. Fonts are system fonts.

## 8. Validation (actual results)
| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | pass (0 errors) |
| `npx eslint .` | pass (0 problems) |
| `pnpm build` | pass; JS 3,421 kB (1,175 kB gzip) — Vite chunk-size warning, not code-split |
| `npx playwright test` (Edge, `evidence/phase-01/playwright-run.log`, `playwright-results.json`) | **10 passed**, 5.3 min |

Automated test coverage (dev server with `?inspect` probe): settling; horizontal and vertical drag with kinematic/dynamic state; fast drag-release; 12 repeated drags with rope-link distance and finiteness checks; rotation, deterministic front/back via keyboard flip (facing asserted numerically), strap twist (`|twist|>0.5 rad` asserted); reset; resize at 3 sizes; `pointercancel` and window blur recovery; debug toggle; reduced-motion static fallback; mobile (Pixel 7 emulation, CDP touch drag). Every desktop test asserts zero page errors / `console.error`; mobile asserts the same.

Not covered by automation: lost-pointer-capture event and component-unmount cleanup (implemented in code, not exercised); WebGL-unavailable and context-loss fallbacks (implemented, untested); offscreen pause (implemented, untested); real-GPU behaviour; real touch hardware; a physical-fidelity comparison with the references.

## 9. Screenshots (`evidence/phase-01/`)
`01-initial.png`, `02-front-face.png`, `03-dragged.png`, `04-back-face.png`, `05-twisted-ribbon.png`, `06-mobile-initial.png`, `06-mobile-dragging.png`, `07-reduced-motion-static.png`.
Manual observations (my reading of the images, not assertions): front/back artwork reads correctly; strap meets the swivel and hook; the card shows glossy edges and a soft shadow; in 05 the card is edge-on with the strap turned; in the mobile drag the strap visibly angles into the clip. Material realism versus the references is a judgement for the reviewer.

## 10. Performance observations
Only measurement: **3.4 fps** in headless Edge on **software GL (SwiftShader)**, desktop 1440×960. That reflects the CPU rasteriser, not a real GPU, and says nothing about real-hardware fps; none was measured. Tests are therefore frame-count-based, and physics ran in slow motion during them. Design measures (unverified by profiling): DPR capped 1–2 (1–1.5 on coarse pointers), environment baked once (`frames={1}`), 1024 shadow map, rendering paused offscreen/hidden, no React state updates per frame, scratch objects reused. Bundle is large; code-splitting is not done.

## 11. Outstanding limitations
- Physics feel was validated numerically and visually in slow motion only; tuning on a real GPU at 60 fps is needed.
- Strap is at full rope extension at rest, so downward pulls are clamped to the arc (by design; Vercel's setup is similar).
- Ribbon is a 4-point curve; bending is gentle compared with a many-segment rope.
- Strap hand-off between twist and card yaw is linear along the length; no fabric stiffness model.
- `meshline` is an unused dependency; masthead/footer chrome is retained from Codex and could be trimmed.
- Debug view only in dev builds; `?inspect` probe and `__ribbonTwist` exist only in dev.
- Single-chunk 3.4 MB bundle.

## 12. Local startup
```
pnpm install
pnpm dev          # http://127.0.0.1:5173  (add ?inspect for test probes)
pnpm build && pnpm preview
npx playwright test   # needs Microsoft Edge installed
```

## 13. Independent review checklist
- [ ] Open on a real GPU; confirm smooth ≥ 60 fps desktop and acceptable mobile.
- [ ] Drag slowly, fast, repeatedly; confirm it never sticks and never explodes.
- [ ] Spin the card several turns; strap winds without flipping or tearing.
- [ ] Both faces readable; edge details and slot/clip alignment acceptable.
- [ ] Touch: scroll outside the card, drag on the card.
- [ ] Keyboard: Tab to badge, Enter/Space flips; reset and debug switch reachable.
- [ ] OS reduced-motion → static poster and "Enable simulation".
- [ ] Block WebGL → static fallback.
- [ ] Confirm asset provenance and decide on `meshline` removal and chrome trimming.
- [ ] Judge visual closeness to the references.
