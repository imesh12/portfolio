import { CatmullRomCurve3, Vector3 } from 'three'

/**
 * Allocation-free ribbon centreline + frame solver.
 *
 * - Centreline: centripetal Catmull-Rom through the control points (no overshoot/cusps),
 *   densely sampled then re-sampled at uniform ARC LENGTH so geometry, twist and UVs are
 *   spaced by physical distance rather than by curve parameter.
 * - Frames: rotation-minimising (double-reflection, Wang et al. 2008) transport of the
 *   width direction from a fixed anchor orientation, so no arbitrary rotation is added per sample.
 * - Twist: one scalar, the signed angle about the end tangent between the transported frame and
 *   the target (card) side direction, unwrapped against its own history so it is continuous.
 *   It is distributed linearly along arc length.
 */
export class RibbonFrames {
  readonly samples: number
  readonly curve: CatmullRomCurve3
  readonly centers: Vector3[]
  readonly tangents: Vector3[]
  readonly sides: Vector3[]    // width direction, unit, includes distributed twist
  readonly normals: Vector3[]  // tangent x side, unit
  readonly arc: Float32Array   // cumulative length at each sample
  length = 0
  twist = 0                    // continuous (unwrapped) end twist, radians
  rawAngle = 0                 // wrapped angle measured this update
  degenerate = false

  private readonly dense: Vector3[]
  private readonly denseArc: Float32Array
  private readonly transported: Vector3[]
  private readonly dim: number
  private readonly a = new Vector3()
  private readonly b = new Vector3()
  private readonly c = new Vector3()
  private readonly target = new Vector3()
  readonly anchorSide = new Vector3(1, 0, 0)

  constructor(controlCount: number, samples: number, density = 3) {
    this.samples = samples
    this.dim = samples * density
    const mk = (n: number) => Array.from({ length: n }, () => new Vector3())
    this.curve = new CatmullRomCurve3(mk(controlCount), false, 'centripetal')
    this.centers = mk(samples + 1); this.tangents = mk(samples + 1)
    this.sides = mk(samples + 1); this.normals = mk(samples + 1); this.transported = mk(samples + 1)
    this.dense = mk(this.dim + 1)
    this.denseArc = new Float32Array(this.dim + 1)
    this.arc = new Float32Array(samples + 1)
  }

  get controls() { return this.curve.points }

  reset() { this.twist = 0; this.rawAngle = 0 }

  /** Recompute everything from `controls` (filled by the caller) and the target end side direction. */
  update(endSide: Vector3) {
    const { dense, denseArc, dim, samples, centers, tangents, transported, a, b, c, target } = this
    // 1. dense curve samples + cumulative length
    denseArc[0] = 0
    for (let i = 0; i <= dim; i++) {
      this.curve.getPoint(i / dim, dense[i])
      if (i) denseArc[i] = denseArc[i - 1] + dense[i].distanceTo(dense[i - 1])
    }
    const total = denseArc[dim]
    this.length = total
    this.degenerate = !(total > 1e-6) || !Number.isFinite(total)
    if (this.degenerate) return
    // 2. uniform arc-length re-sampling (monotonic pointer, no allocation)
    let j = 0
    for (let i = 0; i <= samples; i++) {
      const s = (i / samples) * total
      while (j < dim - 1 && denseArc[j + 1] < s) j++
      const span = denseArc[j + 1] - denseArc[j]
      const f = span > 1e-9 ? (s - denseArc[j]) / span : 0
      centers[i].lerpVectors(dense[j], dense[j + 1], Math.min(Math.max(f, 0), 1))
      this.arc[i] = s
    }
    // 3. tangents by central differences (one-sided at the ends)
    for (let i = 0; i <= samples; i++) {
      const p = centers[Math.max(i - 1, 0)], n = centers[Math.min(i + 1, samples)]
      tangents[i].subVectors(n, p)
      if (tangents[i].lengthSq() < 1e-14) tangents[i].set(0, -1, 0)
      tangents[i].normalize()
    }
    // 4. rotation-minimising transport of the width direction from the fixed anchor orientation
    const t0 = tangents[0]
    const r0 = transported[0].copy(this.anchorSide)
    if (Math.abs(r0.dot(t0)) > 0.98) r0.set(0, 0, 1)
    r0.addScaledVector(t0, -r0.dot(t0)).normalize()
    for (let i = 1; i <= samples; i++) {
      const r = transported[i], rp = transported[i - 1], tp = tangents[i - 1], t = tangents[i]
      const v1 = a.subVectors(centers[i], centers[i - 1])
      const c1 = v1.dot(v1)
      if (c1 < 1e-14) { r.copy(rp); continue }
      // reflect previous frame in the plane bisecting the chord
      const rL = b.copy(rp).addScaledVector(v1, -(2 / c1) * v1.dot(rp))
      const tL = c.copy(tp).addScaledVector(v1, -(2 / c1) * v1.dot(tp))
      const v2 = tL.subVectors(t, tL)           // reuse c as v2
      const c2 = v2.dot(v2)
      r.copy(rL)
      if (c2 > 1e-14) r.addScaledVector(v2, -(2 / c2) * v2.dot(rL))
      r.addScaledVector(t, -r.dot(t))           // re-orthogonalise against the tangent
      if (r.lengthSq() < 1e-14) r.copy(rp)
      r.normalize()
    }
    // 5. end twist: transported frame -> target (card) side, about the end tangent
    const te = tangents[samples], re = transported[samples]
    target.copy(endSide).addScaledVector(te, -endSide.dot(te))
    if (target.lengthSq() > 1e-6) {
      target.normalize()
      const angle = Math.atan2(a.crossVectors(re, target).dot(te), re.dot(target))
      this.rawAngle = angle
      // continuous: step by the wrapped difference from the previous value
      const d = Math.atan2(Math.sin(angle - this.twist), Math.cos(angle - this.twist))
      this.twist += d
    }
    // 6. apply twist progressively along arc length
    for (let i = 0; i <= samples; i++) {
      const theta = this.twist * (this.arc[i] / total)
      const t = tangents[i], r = transported[i], s = this.sides[i]
      const cs = Math.cos(theta), sn = Math.sin(theta)
      // r rotated about t by theta (r is already perpendicular to t)
      s.copy(r).multiplyScalar(cs).addScaledVector(a.crossVectors(t, r), sn).normalize()
      this.normals[i].crossVectors(t, s).normalize()
    }
  }

  /**
   * Largest LOCAL TWIST (rad) between adjacent samples: the angle between sides[i] and sides[i-1] after
   * rotating the latter by the minimal rotation that carries tangent[i-1] onto tangent[i]. Bending alone gives 0;
   * only real twist (or a frame defect) shows up here.
   */
  maxLocalTwist() {
    const { a, b, c } = this
    let m = 0
    for (let i = 1; i <= this.samples; i++) {
      const t0 = this.tangents[i - 1], t1 = this.tangents[i], r = this.sides[i - 1]
      const k = a.crossVectors(t0, t1), sin = k.length(), cos = Math.min(1, Math.max(-1, t0.dot(t1)))
      if (sin > 1e-9) {
        k.divideScalar(sin)
        // Rodrigues: r' = r cos + (k x r) sin + k (k.r)(1 - cos)
        b.copy(r).multiplyScalar(cos).addScaledVector(c.crossVectors(k, r), sin).addScaledVector(k, k.dot(r) * (1 - cos))
      } else b.copy(r)
      m = Math.max(m, Math.acos(Math.min(1, Math.max(-1, b.dot(this.sides[i])))))
    }
    return m
  }
}
