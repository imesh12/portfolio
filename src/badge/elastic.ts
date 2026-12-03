import { useEffect, useMemo, type RefObject } from 'react'
import { useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier'
import { ANCHOR, CARD_MASS, ELASTIC, HARD_REACH, REST_REACH, ROPE_BODIES, ROPE_MASS, SEGMENT_DAMPING, SEG_MAX, SEG_NATURAL, SEG_REST, SPRING_LAW, SPRING_STIFFNESS_LIMITED, TIMESTEP, UNSTRETCHED_LENGTH } from './config'
import { stableStiffness, tension, type SpringLaw } from './elasticMath'

type BodyRef = RefObject<RapierRigidBody | null>
export interface ElasticDiagnostics {
  enabled: boolean, steps: number, finite: boolean
  /** peaks since the last reset */
  maxTension: number, maxImpulse: number, maxSegmentStretchRatio: number, maxChainLength: number, maxPinReach: number
  /** latest */
  chainLength: number, pinReach: number, tension: number[], segmentLengths: number[]
  stepMsMean: number
  config: Record<string, number | string | boolean>
}

/**
 * Tension-only elastic strap, applied as impulses inside the FIXED physics step (never from the render loop).
 *
 * All segments use the velocities sampled at the START of the step (plain explicit / Jacobi update): writing impulses back into the
 * local velocities would feed each segment's own impulse into its neighbour's damper as a spurious relative velocity.
 *
 * Per segment between nodes A (nearer the anchor) and B, with natural length l0:
 *   d = pB - pA, len = |d|, n = d / len, x = len - l0
 *   x <= 0            -> slack: no force at all (no compression, no damping)
 *   x > 0             -> F = max(0, T(x) + c_seg * (vB - vA).n)   T: progressive, smoothly saturating (see elasticMath.ts)
 *   impulse j = min(F, Tmax) * dt applied +j n to A and -j n to B (skipped for fixed / kinematic ends).
 * c_seg is clamped each step to 0.5 mEff / dt so the explicit damper can never reverse the relative velocity.
 *
 * End-to-end damper: the light rope nodes cannot carry a stable per-segment dashpot strong enough to damp the slow
 * bounce mode, so a Kelvin-Voigt damper acts on the whole strap: F_d = C_total * d(reach)/dt, only while the strap is
 * stretched beyond its rest reach, never exceeding the last segment's tension when it would reduce the pull, and
 * limited to 0.9 m_lump |v| per step. Together the net strap force is never negative (the band cannot push).
 */
export function useElasticStrap(chain: BodyRef[], card: BodyRef, report: (d: ElasticDiagnostics | null) => void) {
  const n = ROPE_BODIES
  const s = useMemo(() => ({
    pos: new Float64Array(3 * (n + 1)), vel: new Float64Array(3 * (n + 1)), invM: new Float64Array(n + 1),
    imp: { x: 0, y: 0, z: 0 }, tension: new Array<number>(n).fill(0), seg: new Array<number>(n).fill(0),
    d: { enabled: ELASTIC.enabled, steps: 0, finite: true, maxTension: 0, maxImpulse: 0, maxSegmentStretchRatio: 0, maxChainLength: 0, maxPinReach: 0,
      chainLength: 0, pinReach: 0, tension: [] as number[], segmentLengths: [] as number[], stepMsMean: 0,
      config: {} as Record<string, number | string | boolean> } as ElasticDiagnostics,
  }), [n])
  const ropeMass = ROPE_MASS / n
  const law = useMemo<SpringLaw>(() => ({ ...SPRING_LAW }), [])
  const pt = useMemo(() => ({ x: 0, y: 0, z: 0 }), [])
  const applyAtPin = (b: RapierRigidBody, impulse: { x: number, y: number, z: number }, pos: Float64Array, o: number) => {
    pt.x = pos[o]; pt.y = pos[o + 1]; pt.z = pos[o + 2]
    b.applyImpulseAtPoint(impulse, pt, true)
  }

  useBeforePhysicsStep(world => {
    if (!ELASTIC.enabled) return
    const body = chain.map(r => r.current)
    if (body.some(b => !b?.isValid())) return
    const dt = world.timestep
    // Stability guard against the step the engine ACTUALLY uses (the first steps run at the default 1/60 before the configured
    // step takes effect): never exceed the explicit-integration stiffness bound for this dt.
    law.k = Math.min(SPRING_LAW.k, stableStiffness(ropeMass, dt))
    const t0 = import.meta.env.DEV ? performance.now() : 0
    const { pos, vel, invM, imp, d } = s
    const cardBody = card.current
    const cardDynamic = !!cardBody?.isDynamic()
    for (let i = 0; i <= n; i++) {
      const t = body[i]!.translation(), v = body[i]!.linvel()
      pos[3 * i] = t.x; pos[3 * i + 1] = t.y; pos[3 * i + 2] = t.z
      vel[3 * i] = v.x; vel[3 * i + 1] = v.y; vel[3 * i + 2] = v.z
    }
    // inverse masses: fixed anchor 0; ropes 1/m; the last rope node is rigidly pinned to the card (lumped), 0 while the card is kinematic
    invM[0] = 0
    for (let i = 1; i < n; i++) invM[i] = 1 / ropeMass
    invM[n] = cardDynamic ? 1 / (ropeMass + CARD_MASS) : 0
    let chainLen = 0, lastT = 0
    for (let i = 1; i <= n; i++) {
      const a = 3 * (i - 1), b = 3 * i
      const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2]
      const len = Math.hypot(dx, dy, dz)
      chainLen += len
      s.seg[i - 1] = len
      if (!(len > 1e-6) || !Number.isFinite(len)) { s.tension[i - 1] = 0; continue }
      const nx = dx / len, ny = dy / len, nz = dz / len
      const x = len - SEG_NATURAL[i - 1]
      let F = 0
      if (x > 0) {
        const cdot = (vel[b] - vel[a]) * nx + (vel[b + 1] - vel[a + 1]) * ny + (vel[b + 2] - vel[a + 2]) * nz
        const invSum = invM[i - 1] + invM[i]
        const mEff = invSum > 0 ? 1 / invSum : Infinity
        const cDamp = Math.min(SEGMENT_DAMPING, 0.5 * mEff / dt)
        F = Math.min(Math.max(0, tension(x, law) + cDamp * cdot), ELASTIC.maxTension)
        d.maxSegmentStretchRatio = Math.max(d.maxSegmentStretchRatio, len / SEG_NATURAL[i - 1])
      }
      s.tension[i - 1] = F
      lastT = F
      if (F > 0) {
        const j = F * dt
        d.maxImpulse = Math.max(d.maxImpulse, j)
        if (invM[i - 1] > 0) { imp.x = j * nx; imp.y = j * ny; imp.z = j * nz; body[i - 1]!.applyImpulse(imp, true) }
        if (invM[i] > 0) {
          imp.x = -j * nx; imp.y = -j * ny; imp.z = -j * nz
          if (i === n) applyAtPin(cardBody!, imp, pos, b) // the last node is pinned to the card: the force acts on the card at the pin
          else body[i]!.applyImpulse(imp, true)
        }
      }
      d.maxTension = Math.max(d.maxTension, F)
    }
    // whole-strap damper (see header)
    const e = 3 * n
    const rx = pos[e] - ANCHOR.x, ry = pos[e + 1] - ANCHOR.y, rz = pos[e + 2] - ANCHOR.z
    const reach = Math.hypot(rx, ry, rz)
    if (reach > REST_REACH + 1e-3 && invM[n] > 0 && Number.isFinite(reach)) {
      const ux = rx / reach, uy = ry / reach, uz = rz / reach
      const vAx = vel[e] * ux + vel[e + 1] * uy + vel[e + 2] * uz   // start-of-step velocity; > 0 while the strap is lengthening
      const mLump = 1 / invM[n]
      let jd = ELASTIC.totalDamping * vAx * dt
      jd = Math.max(-0.9 * mLump * Math.abs(vAx), Math.min(0.9 * mLump * Math.abs(vAx), jd))
      if (jd < 0) jd = Math.max(jd, -lastT * dt) // contracting: damping may reduce the pull but never turn it into a push
      imp.x = -jd * ux; imp.y = -jd * uy; imp.z = -jd * uz
      applyAtPin(cardBody!, imp, pos, e)
    }
    d.steps++
    d.chainLength = chainLen; d.pinReach = reach
    d.maxChainLength = Math.max(d.maxChainLength, chainLen); d.maxPinReach = Math.max(d.maxPinReach, reach)
    if (!Number.isFinite(chainLen) || !Number.isFinite(reach)) d.finite = false
    if (import.meta.env.DEV) d.stepMsMean = d.steps > 1 ? d.stepMsMean * 0.98 + (performance.now() - t0) * 0.02 : performance.now() - t0
  })

  // dev-only probe (`?inspect`): window.__elastic() returns a snapshot; window.__elasticReset() clears the peaks
  useEffect(() => {
    if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('inspect')) return
    const { d } = s
    d.config = { preset: ELASTIC.preset, maxExtension: ELASTIC.maxExtension, totalStiffness: ELASTIC.totalStiffness, totalDamping: ELASTIC.totalDamping,
      progressive: ELASTIC.progressive, segmentStiffness: SPRING_LAW.k, stiffnessLimitedByStability: SPRING_STIFFNESS_LIMITED, maxTension: ELASTIC.maxTension,
      widthContraction: ELASTIC.widthContraction, materialTexture: ELASTIC.materialTexture, timestep: TIMESTEP, segmentRest: SEG_REST, restReach: REST_REACH, unstretchedLength: UNSTRETCHED_LENGTH,
      naturalSegment0: SEG_NATURAL[0], naturalSegmentLast: SEG_NATURAL[SEG_NATURAL.length - 1], segmentHardMax: SEG_MAX, hardReach: HARD_REACH }
    report(d)
    window.__elastic = () => ({ ...d, tension: [...s.tension], segmentLengths: [...s.seg] })
    window.__elasticReset = () => { d.maxTension = 0; d.maxImpulse = 0; d.maxSegmentStretchRatio = 0; d.maxChainLength = 0; d.maxPinReach = 0 }
    return () => { delete window.__elastic; delete window.__elasticReset; report(null) }
  }, [s, report])
}

declare global {
  interface Window { __elastic?: () => ElasticDiagnostics, __elasticReset?: () => void }
}
