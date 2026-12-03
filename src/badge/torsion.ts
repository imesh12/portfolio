import { useMemo, type RefObject } from 'react'
import { useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier'
import * as T from 'three'
import { RibbonFrames } from './ribbonMath'
import { ANCHOR, CLIP_LOCAL, STRAP_SAMPLES, TORSION } from './config'

export interface TorsionState {
  /** Continuous strap twist at the card (rad), measured from raw physics bodies. */
  twist: number
  /** Equilibrium twist: 0 (front), +-PI (back). Chosen on release / keyboard flip. */
  rest: number
  /** Latest applied torque magnitude, for diagnostics. */
  torque: number
}
/** Biased toward the front: the back face is chosen only past 0.7 PI (126 deg) of twist. */
export const nearestFace = (twist: number) => (Math.abs(twist) > Math.PI * 0.7 ? Math.sign(twist) * Math.PI : 0)

/**
 * Real fabric resists twisting. The spherical joint is free about the strap axis, so without this the
 * card keeps any yaw forever and the ribbon renders the whole accumulated twist (the Task 001 chain-of-twists defect).
 * Applies a torsional spring + damper torque to the card about the strap's end tangent while it is dynamic.
 */
export function useStrapTorsion(card: RefObject<RapierRigidBody | null>, chain: RefObject<RapierRigidBody | null>[], state: TorsionState) {
  const s = useMemo(() => ({
    frames: new RibbonFrames(chain.length + 2, STRAP_SAMPLES), countdown: 0, valid: false,
    q: new T.Quaternion(), side: new T.Vector3(), pin: new T.Vector3(), axis: new T.Vector3(), tq: { x: 0, y: 0, z: 0 },
  }), [chain.length])
  useBeforePhysicsStep(world => {
    const body = card.current
    if (!body?.isValid()) return
    const dt = world.timestep
    const { frames, q, side, pin, axis } = s
    // The frame solve (64 samples) runs at the accepted 60 Hz cadence; the torque itself is applied every step.
    // At dt = 1/60 (compatibility mode) this is every step, i.e. identical to TASK 002.
    if (s.countdown-- <= 0) {
      s.countdown = Math.max(1, Math.round(1 / 60 / dt)) - 1
      const ctrl = frames.controls
      ctrl[0].copy(ANCHOR)
      chain.forEach((r, i) => { const t = r.current!.translation(); ctrl[i + 1].set(t.x, t.y, t.z) })
      const bt = body.translation(), br = body.rotation()
      q.set(br.x, br.y, br.z, br.w)
      pin.copy(CLIP_LOCAL).applyQuaternion(q)
      ctrl[ctrl.length - 1].set(bt.x + pin.x, bt.y + pin.y, bt.z + pin.z)
      side.set(1, 0, 0).applyQuaternion(q)
      frames.update(side)
      if (frames.degenerate) return
      state.twist = frames.twist
      axis.copy(frames.tangents[frames.samples])
      s.valid = true
    }
    if (!s.valid) return
    if (!body.isDynamic()) { state.torque = 0; return }
    const err = Math.max(-TORSION.maxAngle, Math.min(TORSION.maxAngle, state.twist - state.rest))
    const w = body.angvel()
    const spin = w.x * axis.x + w.y * axis.y + w.z * axis.z
    const torque = -TORSION.stiffness * err - TORSION.damping * spin
    state.torque = torque
    const k = torque * dt
    s.tq.x = axis.x * k; s.tq.y = axis.y * k; s.tq.z = axis.z * k
    body.applyTorqueImpulse(s.tq, true)
  })
}
