# Phase 1 reference research

## Vercel Ship 2024

Paul Henschel’s April 17, 2024 article credits a Blender animation from Studio Basement as inspiration. The final embedded `App.js` under *Finishing touches* combines three one-unit rope limits with a spherical joint 1.45 units above the card body’s origin. Its perspective camera sits at `[0, 0, 13]` with a 25° field of view. Gravity is `[0, -40, 0]`, linear and angular damping are both 2, and the solver uses an interpolated 1/60-second step. [Vercel article and final implementation](https://vercel.com/blog/building-an-interactive-3d-event-badge-with-react-three-fiber#finishing-touches)

The example captures the pointer, stores the grab offset, and moves a position-controlled kinematic card until release. The final strap uses 32 subdivisions of a chordal Catmull–Rom curve. Two smoothed interior points reduce visual jitter. Environment light panels produce reflections on the card and fitting. [Final implementation](https://vercel.com/blog/building-an-interactive-3d-event-badge-with-react-three-fiber#finishing-touches)

## Assets and reuse

| Asset in the Ship example | Provenance and use | Phase 1 reuse decision |
| --- | --- | --- |
| [tag.glb](https://assets.vercel.com/image/upload/contentful/image/e5382hct74si/5huRVDzcoDwnbgrKUo1Lzs/53b6dd7d6b4ffcdbd338fa60265949e1/tag.glb) | The final sample loads this Vercel-hosted asset and uses its card, clip and clamp geometry, base texture and metal material. | The article supplies no explicit asset redistribution terms. Generate the card, fitting and artwork locally. |
| [band.jpg](https://assets.vercel.com/image/upload/contentful/image/e5382hct74si/SOT1hmCesOHxEYxL7vkoZ/c57b29c85912047c414311723320c16b/band.jpg) | The sample repeats this Vercel-hosted texture along the MeshLine. | Reuse permission remains unestablished. Generate an original repeating strap texture. |

Both CDN requests returned HTTP 200 during inspection. The 261,320-byte GLB header and JSON identify glTF 2.0, the Khronos Blender exporter v4.0.44, meshes named `card`, `clip`, `clamp`, materials `base`, `metal`, and an embedded JPEG. The asset metadata contains the generator and version. The 9,138-byte band image shows white Ship event lettering on black. Reference media stayed outside the project.

## Nelson’s portfolio

The live hero was inspected in Chrome using Playwright at a 1440 × 960 CSS viewport. A slightly tilted, white portrait-format card occupies the right side of a dark hero. Its dark strap has thin orange borders, repeated light lettering, a reflective end fitting and a separate oval ring passing through a horizontal slot. The face uses a personal portrait, bold typography and orange accents. The prototype takes the visible connection and contrast as visual references. The observed rendering alone cannot establish which joints, engine or shader Nelson used. [Nelson’s live portfolio](https://nelkuadjo.vercel.app/)

## Technical references

- Fiber’s compatibility note pairs React 19 with Fiber 9. Rapier’s React wrapper v2.2.0 declares peers of React `^19`, Fiber `^9.0.4`, and Three `>=0.159.0`. [Fiber README](https://github.com/pmndrs/react-three-fiber) · [React Three Rapier](https://github.com/pmndrs/react-three-rapier) · [Rapier wrapper package manifest](https://raw.githubusercontent.com/pmndrs/react-three-rapier/main/packages/react-three-rapier/package.json)
- MeshLine creates thick lines from camera-facing triangles. Its width callback and texture repeats control appearance along the curve. A real width axis that rotates with the fitting requires explicit ribbon vertices. This design inference follows from the documented billboard geometry. [MeshLine](https://github.com/pmndrs/meshline)
- Three supports open Catmull–Rom splines through 3D control points. Drei Lightformers inside an Environment can create local studio reflections. [Three.js](https://threejs.org/docs/) · [CatmullRomCurve3](https://threejs.org/docs/pages/CatmullRomCurve3.html) · [Drei](https://github.com/pmndrs/drei) · [Lightformer](https://drei.docs.pmnd.rs/staging/lightformer)
- Position-based kinematic bodies derive velocity from their prescribed targets. Colliders define contact shapes and supply mass properties. These distinctions matter for a controlled grab followed by dynamic release. [Rapier overview](https://rapier.rs/docs/) · [Rapier JavaScript body guide](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/)
