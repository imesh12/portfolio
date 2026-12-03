import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { RibbonFrames } from './ribbonMath'
import { BASELINE_REST_RENDER_LENGTH, CLIP_LOCAL, ELASTIC, STRAP_SAMPLES } from './config'

/** Subdivisions along the strap. 64 is the lowest count whose silhouette stays smooth at the extreme bend in the evidence set. */
export const SAMPLES = STRAP_SAMPLES
/** World width of the strap. Card is 1.94 wide, so this is 13.9 %; the swivel loop inside width is ~0.29. */
export const STRAP_WIDTH = 0.27
const THICKNESS = 0.006
const TEX_W = 256, TEX_H = 1024
/** World length of one texture tile along the strap keeps the print at its true aspect ratio. */
const TILE = (TEX_H / TEX_W) * STRAP_WIDTH

type NodeRef = RefObject<T.Group | null>
export interface RibbonDiagnostics {
  twist: number, rawAngle: number, length: number, maxLocalTwist: number, endResidual: number,
  widthMin: number, widthMax: number, finite: boolean, strain: number, vEnd: number, vMonotone: boolean, vStepRatio: number, updateMs: number, vertices: number
  samplesN: number, frames: { c: number[][], s: number[][], t: number[][] } | null
}

function drawFabric() {
  const canvas = document.createElement('canvas')
  canvas.width = TEX_W; canvas.height = TEX_H
  const c = canvas.getContext('2d')!
  c.fillStyle = '#2b2d2b'; c.fillRect(0, 0, TEX_W, TEX_H)
  // fine twill weave
  c.lineWidth = 1.3
  for (let y = -TEX_W; y < TEX_H + TEX_W; y += 6) {
    c.strokeStyle = 'rgba(120,124,112,0.20)'; c.beginPath(); c.moveTo(0, y); c.lineTo(TEX_W, y + TEX_W * 0.35); c.stroke()
  }
  for (let y = 0; y < TEX_H; y += 3) { c.fillStyle = y % 6 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.025)'; c.fillRect(0, y, TEX_W, 1) }
  // orange piping near both edges
  for (const x of [10, TEX_W - 22]) {
    c.fillStyle = '#e0773f'; c.fillRect(x, 0, 12, TEX_H)
    c.fillStyle = 'rgba(255,214,170,0.55)'; c.fillRect(x + 2, 0, 3, TEX_H)
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(x + 9, 0, 3, TEX_H)
  }
  c.fillStyle = '#141514'; c.fillRect(0, 0, 3, TEX_H); c.fillRect(TEX_W - 3, 0, 3, TEX_H)
  // printed text, reading along the strap
  c.fillStyle = '#efeee3'; c.textAlign = 'center'; c.textBaseline = 'middle'
  for (const y of [256, 768]) {
    c.save(); c.translate(TEX_W / 2, y); c.rotate(Math.PI / 2)
    c.font = '800 76px "Segoe UI", Arial, sans-serif'; c.fillText('FORMLAB', 0, 4)
    c.restore()
  }
  for (const y of [0, 512, 1024]) {
    c.fillStyle = '#e0773f'; c.beginPath(); c.arc(TEX_W / 2, y, 16, 0, Math.PI * 2); c.fill()
  }
  return canvas
}

function makeRibbon(maxAniso: number) {
  const stations = SAMPLES + 1
  const vertsPerLayer = stations * 2
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(vertsPerLayer * 2 * 3), 3).setUsage(T.DynamicDrawUsage)
  const normal = new T.BufferAttribute(new Float32Array(vertsPerLayer * 2 * 3), 3).setUsage(T.DynamicDrawUsage)
  const uv = new T.BufferAttribute(new Float32Array(vertsPerLayer * 2 * 2), 2).setUsage(T.DynamicDrawUsage)
  const index: number[] = []
  for (let i = 0; i < SAMPLES; i++) {
    const a = 2 * i, b = a + 1, c = a + 2, d = a + 3, o = vertsPerLayer
    index.push(a, c, b, b, c, d)             // front layer, faces +normal
    index.push(o + a, o + b, o + c, o + b, o + d, o + c) // back layer, reversed winding
  }
  for (let i = 0; i < stations; i++) { // u is constant; the back layer is flipped so text is not mirrored
    uv.setX(2 * i, 0); uv.setX(2 * i + 1, 1)
    uv.setX(vertsPerLayer + 2 * i, 1); uv.setX(vertsPerLayer + 2 * i + 1, 0)
  }
  geometry.setAttribute('position', position); geometry.setAttribute('normal', normal); geometry.setAttribute('uv', uv)
  geometry.setIndex(index)
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1.5, 0), 6)
  const texture = new T.CanvasTexture(drawFabric())
  texture.wrapT = T.RepeatWrapping; texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = Math.min(16, maxAniso); texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  return { geometry, position, normal, uv, texture }
}

export function Ribbon({ joints, card, debug = false }: { joints: NodeRef[], card: NodeRef, debug?: boolean }) {
  const gl = useThree(s => s.gl)
  const inspect = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('inspect')
  const ribbon = useMemo(() => makeRibbon(gl.capabilities.getMaxAnisotropy()), [gl])
  const solver = useMemo(() => new RibbonFrames(joints.length + 1, SAMPLES), [joints.length])
  const scratch = useMemo(() => ({ side: new T.Vector3(), normal: new T.Vector3(), p: new T.Vector3(), q: new T.Quaternion(), target: new T.Vector3(1, 0, 0) }), [])
  // dev-only frame overlay (disabled unless `debug`): tangent green, width red, normal blue per 4th sample
  const overlay = useMemo(() => {
    const g = new T.BufferGeometry()
    const n = Math.ceil(SAMPLES / 4) + 1
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3 * 2 * 3), 3).setUsage(T.DynamicDrawUsage))
    const col = new Float32Array(n * 3 * 2 * 3)
    for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) for (let e = 0; e < 2; e++) {
      const o = ((k * 3 + a) * 2 + e) * 3; col[o + (a === 0 ? 1 : a === 1 ? 0 : 2)] = 1
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.boundingSphere = new T.Sphere(new T.Vector3(0, 1.5, 0), 6)
    return g
  }, [])
  useEffect(() => () => { ribbon.geometry.dispose(); ribbon.texture.dispose(); overlay.dispose() }, [ribbon, overlay])

  useFrame(() => {
    const model = card.current
    if (!model || joints.some(r => !r.current)) return
    const t0 = inspect ? performance.now() : 0
    const { side, p, q, target } = scratch
    const ctrl = solver.controls
    // getWorldPosition refreshes the matrix chain; localToWorld does NOT, so refresh explicitly,
    // otherwise the clip endpoint would trail the rendered card by one physics-interpolated frame.
    joints.forEach((r, i) => r.current!.getWorldPosition(ctrl[i]))
    model.updateWorldMatrix(true, false)
    ctrl[ctrl.length - 1].copy(CLIP_LOCAL).applyMatrix4(model.matrixWorld)
    target.set(1, 0, 0).applyQuaternion(model.getWorldQuaternion(q))
    solver.update(target)
    if (solver.degenerate) return

    const pos = ribbon.position.array as Float32Array, nor = ribbon.normal.array as Float32Array, uv = ribbon.uv.array as Float32Array
    const half = STRAP_WIDTH / 2, off = THICKNESS / 2, layer = (SAMPLES + 1) * 2
    // Elastic strain of the rendered centreline relative to its measured rest length (0 when slack or in compatibility mode).
    const strain = ELASTIC.enabled ? Math.max(0, solver.length / BASELINE_REST_RENDER_LENGTH - 1) : 0
    const sN = Math.min(1, strain / ELASTIC.maxExtension), narrowing = ELASTIC.widthContraction * sN * sN * (3 - 2 * sN)
    // Printed fabric belongs to the material: it stretches with the band (uniform strain) instead of keeping a constant print size.
    const texScale = ELASTIC.materialTexture ? 1 / (1 + strain) : 1
    for (let i = 0; i <= SAMPLES; i++) {
      const c = solver.centers[i], s = solver.sides[i], n = solver.normals[i]
      // canvas text reads toward decreasing v with letter tops toward +u, so negative v makes it read down the strap, un-mirrored
      const v = -solver.arc[i] * texScale / TILE
      // width narrows smoothly with strain, but not near the anchor or the clip (edge factor 0 at the ends, 1 from 15 % inwards)
      const eu = Math.min(1, Math.min(solver.arc[i], solver.length - solver.arc[i]) / (0.15 * solver.length)), edge = eu * eu * (3 - 2 * eu)
      const hw = half * (1 - narrowing * edge)
      for (let k = 0; k < 2; k++) {       // k=0 front layer (+n), k=1 back layer (-n)
        const sign = k ? -1 : 1
        const nx = n.x * sign, ny = n.y * sign, nz = n.z * sign
        for (let e = 0; e < 2; e++) {
          const vi = k * layer + 2 * i + e, w = e ? hw : -hw, o = vi * 3
          pos[o] = c.x + s.x * w + nx * off; pos[o + 1] = c.y + s.y * w + ny * off; pos[o + 2] = c.z + s.z * w + nz * off
          nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz
          uv[vi * 2 + 1] = v
        }
      }
    }
    ribbon.position.needsUpdate = true; ribbon.normal.needsUpdate = true; ribbon.uv.needsUpdate = true

    if (debug) {
      const op = overlay.getAttribute('position') as T.BufferAttribute
      let k = 0
      for (let i = 0; i <= SAMPLES; i += 4) {
        const c = solver.centers[i]
        const dirs = [solver.tangents[i], solver.sides[i], solver.normals[i]]
        for (let a = 0; a < 3; a++) {
          op.setXYZ(k++, c.x, c.y, c.z)
          p.copy(c).addScaledVector(dirs[a], a === 1 ? half : 0.25)
          op.setXYZ(k++, p.x, p.y, p.z)
        }
      }
      op.needsUpdate = true
    }

    if (inspect) {
      side.copy(solver.sides[SAMPLES])
      let finite = true, wmin = Infinity, wmax = 0
      for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i]) || !Number.isFinite(nor[i])) { finite = false; break }
      for (let i = 0; i <= SAMPLES; i++) {
        const a = 2 * i * 3, b = (2 * i + 1) * 3
        const w = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2])
        wmin = Math.min(wmin, w); wmax = Math.max(wmax, w)
      }
      // texture coordinate continuity: v must be strictly monotone with even spacing; vEnd is the material coordinate at the clip
      let monotone = true, dmin = Infinity, dmax = 0
      for (let i = 1; i <= SAMPLES; i++) {
        const dv = uv[(2 * (i - 1)) * 2 + 1] - uv[(2 * i) * 2 + 1] // v decreases along the strap
        if (!(dv > 0)) monotone = false
        dmin = Math.min(dmin, dv); dmax = Math.max(dmax, dv)
      }
      const dx = target.clone().addScaledVector(solver.tangents[SAMPLES], -target.dot(solver.tangents[SAMPLES])).normalize()
      const diag: RibbonDiagnostics = {
        twist: solver.twist, rawAngle: solver.rawAngle, length: solver.length, maxLocalTwist: solver.maxLocalTwist(),
        endResidual: Math.acos(Math.min(1, Math.max(-1, side.dot(dx)))), widthMin: wmin, widthMax: wmax, finite, strain, vEnd: uv[(2 * SAMPLES) * 2 + 1], vMonotone: monotone, vStepRatio: dmin > 0 ? dmax / dmin : Infinity,
        updateMs: performance.now() - t0, vertices: pos.length / 3, samplesN: SAMPLES,
        frames: null,
      }
      window.__ribbon = diag
      window.__ribbonTwist = solver.twist
      window.__ribbonSnapshot = () => ({
        c: solver.centers.map(v => v.toArray()), s: solver.sides.map(v => v.toArray()), t: solver.tangents.map(v => v.toArray()),
      })
    }
  })

  return <>
    <mesh geometry={ribbon.geometry} frustumCulled={false} castShadow>
      <meshPhysicalMaterial map={ribbon.texture} roughness={0.9} metalness={0}
        sheen={0.7} sheenRoughness={0.55} sheenColor="#8a8878" side={T.FrontSide} />
    </mesh>
    {debug && <lineSegments geometry={overlay} frustumCulled={false} renderOrder={10}>
      <lineBasicMaterial vertexColors depthTest={false} />
    </lineSegments>}
  </>
}

declare global {
  interface Window {
    __ribbonTwist?: number
    __ribbon?: RibbonDiagnostics
    __ribbonSnapshot?: () => { c: number[][], s: number[][], t: number[][] }
  }
}
