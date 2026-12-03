# TASK 001 — Recovery report

Inspection performed before any change. Everything below was read from disk or produced by a command in this session.

## 1. Recovered state

| Area | Finding (verified) |
| --- | --- |
| Git | Not a repository. None initialised (per restrictions). |
| Toolchain | Node v24.19.0, pnpm 11.22.0. `node_modules` present and complete (`pnpm ls`: 19 direct packages). |
| Dependencies | react / react-dom 19.2.9, three 0.183.2, @react-three/fiber 9.8.2, drei 10.7.9, rapier 2.2.0, meshline 3.3.1 (installed, **unused** — the ribbon is custom), vite 8.4.1, typescript 5.9.3, eslint 9.39.5, @playwright/test 1.58.2. Exact pins on runtime deps. |
| `pnpm-workspace.yaml` | `minimumReleaseAgeExclude: [vite@8.4.1]` and `strictPeerDependencies: true`. A single, narrowly-scoped release-age exclusion for the Vite version Codex chose; no wildcard. Preserved. |
| Config | `tsconfig.json` (strict, bundler resolution), `vite.config.ts`, `eslint.config.js` (react-hooks rules), `.gitignore` — all coherent. |
| Source present | `src/main.tsx`, `App.tsx`, `Icons.tsx`, `style.css`, `badge/BadgeModel.tsx`, `BadgeRig.tsx`, `Ribbon.tsx`, `interaction.ts`. More complete than the interruption log suggested. |
| Assets | `public/art/front.svg`, `back.svg`, `public/mark.svg`; all hand-authored originals. |
| Docs | `docs/REFERENCE_FINDINGS.md` (Vercel/Nelson/library research). |

## 2. Verified completed work (before my changes)

- Badge geometry: extruded rounded card with real slot hole, bevel, physical material, separate front/back face meshes with planar UVs, ring + swivel + hook + gate + loop fittings.
- Rig: fixed anchor, three rope bodies, three `useRopeJoint`s, spherical joint to card, collision groups, damping.
- Ribbon: orientation-aware dynamic `BufferGeometry` — parallel-transport frames along a centripetal Catmull-Rom curve, twist solved against the card's X axis, unwrapped to avoid flips, scratch vectors reused.
- Interaction: pointer capture, world-plane drag, dynamic↔kinematic switching, release velocity, cancel / lost-capture / blur / visibility / unmount cleanup, keyboard flip, projected-card-shaped `clip-path` on a DOM `<button>` so only the card region captures input (page can scroll elsewhere).
- Page chrome, reduced-motion handling, debug toggle, reset (remount via `key`).

## 3. Incomplete / broken at takeover (verified with `tsc`, `eslint`)

1. `src/badge/BadgeViewport.tsx` **did not exist** but `App.tsx` imports it → build failed (TS2307). No `<Canvas>`, `<Physics>`, lighting or environment existed.
2. `BadgeRig.tsx`: 4 TS2345 errors — joint hooks require non-null `RefObject<RapierRigidBody>`.
3. `index.html` `<title>` contained mojibake (`窶・`) instead of an em dash.
4. No Playwright config, no tests, no evidence directory, no implementation report.
5. Card did not cast shadows; lettering on the strap read mirrored/rotated the wrong way.

## 4. Decisions

| Decision | Reason |
| --- | --- |
| **Preserve** all Codex source and assets | Sound architecture; no reason to rewrite. |
| **Preserve** custom orientation-aware ribbon over `meshline` | MeshLine is camera-facing and cannot show real axial twist (see `REFERENCE_FINDINGS.md`). `meshline` stays installed but unused; removing it is a dependency change outside scope — flagged in the report. |
| **Preserve** DOM-button input surface with card-shaped clip-path | Gives pointer capture, keyboard access, and scroll-safe touch without R3F event plumbing. |
| **Preserve** original artwork; do **not** use Vercel `tag.glb`/`band.jpg` | Redistribution terms not established. |
| **Create** `BadgeViewport.tsx` | Missing piece: WebGL detection, Canvas, Physics (gravity −40, 1/60 s fixed step, interpolation), studio lighting, Lightformer environment, shadow catcher, offscreen/hidden pause, lost-context fallback, DPR cap. |
| **Fix** ref typing with a local cast helper | Minimal; bodies are mounted when joints resolve. |
| **Adjust** camera z 13→11 | Badge was small in frame; requirement is a large primary object. |
| **Keep** masthead/footer chrome | Original, link-free framing around the study; not a Phase 2+ feature. Noted as a possible simplification for the owner. |
| No dependency installed, upgraded or removed | Restriction. |
