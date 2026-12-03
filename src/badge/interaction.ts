import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useAfterPhysicsStep, useBeforePhysicsStep, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as T from 'three'
import { ANCHOR, CAMERA, DRAG_REACH, ELASTIC, HARD_REACH, LINK, PIN_LOCAL, REST_REACH, ROPE_LENGTH, dragReach } from './config'
import { nearestFace, type TorsionState } from './torsion'

const zero = { x: 0, y: 0, z: 0 }
/** Drag turns the card ~1 rad per 150 px of a 615 px stage; total yaw is clamped so strap twist stays controlled. */
const YAW_PER_HEIGHT = 4.0
const MAX_YAW = Math.PI * 1.1
/** Time constant of the kinematic follow filter (1/SMOOTH s). Removes teleport-like jumps on fast pointer moves. */
const SMOOTH = 30
const MAX_LINEAR = 7, MAX_ANGULAR = 6
/** Time constant of the release-velocity low-pass: equals the accepted 0.35-per-step filter at 1/60 s, now independent of the step size. */
const VEL_TAU = -(1 / 60) / Math.log(1 - 0.35)

export function useBadgeInput(card: RefObject<RapierRigidBody | null>, model: RefObject<T.Group | null>, target: RefObject<HTMLButtonElement | null>, bodies: RefObject<RapierRigidBody | null>[], torsion: TorsionState) {
  const { rapier } = useRapier()
  const { camera, size } = useThree()
  const state = useMemo(() => ({
    pointer: -1, ray: new T.Raycaster(), ndc: new T.Vector2(), plane: new T.Plane(),
    offset: new T.Vector3(), point: new T.Vector3(), normal: new T.Vector3(), pin: new T.Vector3(),
    // goal = where the pointer wants the card; desired/rotation = the smoothed kinematic target actually sent to Rapier
    goal: new T.Vector3(), goalRot: new T.Quaternion(),
    desired: new T.Vector3(), prevDesired: new T.Vector3(), rotation: new T.Quaternion(), prevRot: new T.Quaternion(), dq: new T.Quaternion(),
    // yaw / pitch / roll of the grabbed pose, from a swing-twist split about world Y (a plain Euler split is ambiguous beyond +-90 deg yaw)
    yaw0: 0, pitch0: 0, roll0: 0, tilt: new T.Euler(0, 0, 0, 'XYZ'), qy: new T.Quaternion(), yAxis: new T.Vector3(0, 1, 0),
    velocity: new T.Vector3(), angular: new T.Vector3(), raw: new T.Vector3(),
    startX: 0, startY: 0, time: 0, frames: 0, steps: 0,
    corners: [[-.98, 1.43], [.98, 1.43], [.98, -1.43], [-.98, -1.43]],
    polygon: '', center: new T.Vector3(), 
  }), [])

  useBeforePhysicsStep(world => {
    if (state.pointer < 0 || !card.current) return
    const dt = world.timestep, k = 1 - Math.exp(-dt * SMOOTH)
    state.prevDesired.copy(state.desired); state.prevRot.copy(state.rotation)
    state.desired.lerp(state.goal, k)
    state.rotation.slerp(state.goalRot, k)
    // velocity / angular velocity of the *smoothed* motion, low-passed, used for release momentum
    state.raw.copy(state.desired).sub(state.prevDesired).divideScalar(dt)
    const alpha = 1 - Math.exp(-dt / VEL_TAU)
    state.velocity.lerp(state.raw, alpha)
    state.dq.copy(state.prevRot).invert().premultiply(state.rotation)
    if (state.dq.w < 0) { state.dq.x *= -1; state.dq.y *= -1; state.dq.z *= -1; state.dq.w *= -1 }
    const angle = 2 * Math.acos(Math.min(1, state.dq.w)), s = Math.sqrt(Math.max(0, 1 - state.dq.w * state.dq.w))
    if (s > 1e-6) state.raw.set(state.dq.x / s, state.dq.y / s, state.dq.z / s).multiplyScalar(angle / dt); else state.raw.set(0, 0, 0)
    state.angular.lerp(state.raw, alpha)
    card.current.setNextKinematicTranslation(state.desired)
    card.current.setNextKinematicRotation(state.rotation)
    state.steps++
  })
  // Dev-only timing of the Rapier step (between the last before- and the first after-callback; approximate).
  const perf = useMemo(() => ({ t0: 0, ema: 0, max: 0, count: 0 }), [])
  useBeforePhysicsStep(() => { if (import.meta.env.DEV) perf.t0 = performance.now() })
  useAfterPhysicsStep(() => {
    if (!import.meta.env.DEV) return
    const ms = performance.now() - perf.t0
    perf.ema = perf.count ? perf.ema * .95 + ms * .05 : ms; perf.max = Math.max(perf.max, ms); perf.count++
    window.__physicsMs = { mean: perf.ema, max: perf.max, steps: perf.count }
  })
  useFrame(() => {
    const button = target.current, object = model.current
    if (!button || !object) return
    state.frames++
    object.updateWorldMatrix(true, false)
    // Clip a native touch target to the projected card. The rest of the canvas can scroll.
    const points = state.corners.map(([x, y]) => {
      state.point.set(x, y, .015).applyMatrix4(object.matrixWorld).project(camera)
      return ((state.point.x + 1) * size.width / 2).toFixed(1) + 'px ' + ((1 - state.point.y) * size.height / 2).toFixed(1) + 'px'
    })
    const polygon = 'polygon(' + points.join(',') + ')'
    if (polygon !== state.polygon) { button.style.clipPath = polygon; state.polygon = polygon }
  })
  useEffect(() => {
    const button = target.current
    if (!button) return
    const ray = (e: PointerEvent) => {
      const rect = button.getBoundingClientRect()
      state.ndc.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2)
      state.ray.setFromCamera(state.ndc, camera)
      return state.ray.ray
    }
    const wake = () => bodies.forEach(r => r.current?.wakeUp())
    const down = (e: PointerEvent) => {
      const b = card.current
      if (!b || e.button !== 0 || state.pointer >= 0) return
      state.desired.copy(b.translation()); state.prevDesired.copy(state.desired)
      state.rotation.copy(b.rotation()); state.prevRot.copy(state.rotation)
      state.goal.copy(state.desired); state.goalRot.copy(state.rotation)
      const r = state.rotation
      state.yaw0 = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x))
      state.qy.setFromAxisAngle(state.yAxis, -state.yaw0).multiply(r) // undo yaw: leaves only pitch / roll
      state.tilt.setFromQuaternion(state.qy)
      state.pitch0 = state.tilt.x; state.roll0 = state.tilt.z
      state.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(state.normal), state.desired)
      if (!ray(e).intersectPlane(state.plane, state.offset)) return
      state.offset.sub(state.desired)
      state.startX = e.clientX; state.startY = e.clientY
      state.velocity.set(0, 0, 0); state.angular.set(0, 0, 0); state.time = performance.now()
      button.setPointerCapture(e.pointerId)
      state.pointer = e.pointerId; button.dataset.grabbed = 'true'
      b.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true)
      wake(); e.preventDefault()
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== state.pointer || !ray(e).intersectPlane(state.plane, state.point)) return
      state.time = performance.now()
      const scale = YAW_PER_HEIGHT / size.height
      const dx = e.clientX - state.startX, dy = e.clientY - state.startY
      state.tilt.set(T.MathUtils.clamp(state.pitch0 + dy * scale * .25, -.95, .95), 0, state.roll0, 'XYZ')
      state.goalRot.setFromEuler(state.tilt)
      state.qy.setFromAxisAngle(state.yAxis, T.MathUtils.clamp(state.yaw0 + dx * scale, -MAX_YAW, MAX_YAW))
      state.goalRot.premultiply(state.qy)
      state.point.sub(state.offset)
      // Keep the card inside the visible frame, then inside the physical reach of the strap.
      const hh = Math.tan(T.MathUtils.degToRad(CAMERA.fov / 2)) * CAMERA.z, hw = hh * size.width / size.height
      state.point.x = T.MathUtils.clamp(state.point.x, -(hw - .5), hw - .5)
      state.point.y = T.MathUtils.clamp(state.point.y, -(hh - .6), hh - 1.5)
      state.pin.copy(PIN_LOCAL).applyQuaternion(state.goalRot)
      // Pointer -> target reach. Identity up to the strap's rest reach; beyond it a smooth saturating map (slope 1 at the knee) makes
      // the band progressively harder to pull and stops it short of the hard limit. In compatibility mode extra = 0: the old clamp.
      state.point.add(state.pin).sub(ANCHOR)
      const reach = state.point.length()
      if (reach > 1e-9) state.point.multiplyScalar(dragReach(reach) / reach)
      state.point.add(ANCHOR).sub(state.pin)
      state.goal.copy(state.point)
      wake(); e.preventDefault()
    }
    const finish = (momentum: boolean) => {
      const id = state.pointer
      if (id < 0) return
      state.pointer = -1; button.dataset.grabbed = 'false'
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
      const b = card.current
      if (!b?.isValid()) return
      b.setBodyType(rapier.RigidBodyType.Dynamic, true)
      // The strap settles toward whichever face the card was nearer to when released.
      torsion.rest = nearestFace(torsion.twist)
      const fresh = momentum && performance.now() - state.time < 140
      b.setLinvel(fresh ? state.velocity.clampLength(0, MAX_LINEAR) : zero, true)
      b.setAngvel(fresh ? state.angular.clampLength(0, MAX_ANGULAR) : zero, true)
    }
    const up = (e: PointerEvent) => { if (e.pointerId === state.pointer) finish(true) }
    const cancel = (e: PointerEvent) => { if (e.pointerId === state.pointer) finish(false) }
    const blur = () => finish(false)
    const hidden = () => { if (document.hidden) blur() }
    const flip = (e: KeyboardEvent) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || state.pointer >= 0 || !card.current || e.repeat) return
      e.preventDefault()
      // Toggle the strap's equilibrium between front (0) and back (+PI): the torsion spring turns the card over physically.
      torsion.rest = Math.abs(torsion.rest) > Math.PI / 2 ? 0 : Math.PI
      wake()
    }
    button.addEventListener('pointerdown', down); button.addEventListener('pointermove', move)
    button.addEventListener('pointerup', up); button.addEventListener('pointercancel', cancel)
    button.addEventListener('lostpointercapture', cancel); button.addEventListener('keydown', flip)
    window.addEventListener('blur', blur); document.addEventListener('visibilitychange', hidden)
    // Read-only diagnostic probe for the local Playwright suite (development server only).
    const qa = import.meta.env.DEV && new URLSearchParams(location.search).has('inspect')
    if (qa) window.__badge = () => {
      const b = card.current!, el = button.getBoundingClientRect()
      model.current!.getWorldPosition(state.center).project(camera)
      return { frames: state.frames, dragging: state.pointer >= 0, dynamic: b.isDynamic(),
        center: { x: el.left + (1 + state.center.x) * el.width / 2, y: el.top + (1 - state.center.y) * el.height / 2 },
        bodies: bodies.map(r => { const b = r.current!, p = b.translation(), q = b.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w] }),
        speed: Math.hypot(...Object.values(b.linvel())), link: LINK, ropeLength: ROPE_LENGTH,
        restReach: REST_REACH, hardReach: HARD_REACH, dragKnee: DRAG_REACH.base, elastic: ELASTIC.enabled, maxExtension: ELASTIC.enabled ? ELASTIC.maxExtension : 0,
        torsion: { twist: torsion.twist, rest: torsion.rest, torque: torsion.torque }, physicsSteps: state.steps }
    }
    return () => {
      blur()
      if (qa) delete window.__badge
      button.removeEventListener('pointerdown', down); button.removeEventListener('pointermove', move)
      button.removeEventListener('pointerup', up); button.removeEventListener('pointercancel', cancel)
      button.removeEventListener('lostpointercapture', cancel); button.removeEventListener('keydown', flip)
      window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', hidden)
    }
  }, [bodies, camera, card, model, rapier, size.height, size.width, state, target, torsion])
}

declare global {
  interface Window {
    __physicsMs?: { mean: number, max: number, steps: number }
    __badge?: () => {
      frames: number, dragging: boolean, dynamic: boolean, center: { x: number, y: number }, bodies: number[][], speed: number,
      link: number, ropeLength: number, restReach: number, hardReach: number, dragKnee: number, elastic: boolean, maxExtension: number, torsion: { twist: number, rest: number, torque: number }, physicsSteps: number
    }
  }
}
