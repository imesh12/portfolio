import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { BallCollider, CuboidCollider, RigidBody, interactionGroups, useRopeJoint, useSphericalJoint, type RapierRigidBody } from '@react-three/rapier'
import { Group } from 'three'
import { BadgeModel } from './BadgeModel'
import { Ribbon } from './Ribbon'
import { useBadgeInput } from './interaction'
import { ANCHOR, CARD_MASS, PIN_LOCAL, REST_CARD, ROPE_BODIES, ROPE_MASS, SEG_MAX, SEG_REST } from './config'
import { useElasticStrap } from './elastic'
import { useStrapTorsion, type TorsionState } from './torsion'

const ropeGroups = interactionGroups(1, [])
const cardGroups = interactionGroups(2, [])
// The joint hooks type their refs as non-null; the bodies are mounted before the joints resolve.
type BodyRef = RefObject<RapierRigidBody | null>
const req = (r: BodyRef) => r as RefObject<RapierRigidBody>

const noop = () => undefined
function RopeLink({ a, b }: { a: BodyRef, b: BodyRef }) {
  // Hard maximum length: the nominal LINK in compatibility mode, LINK * (1 + maxExtension) as a safety limit when elastic.
  useRopeJoint(req(a), req(b), [[0, 0, 0], [0, 0, 0], SEG_MAX])
  return null
}
function PinJoint({ rope, card }: { rope: BodyRef, card: BodyRef }) {
  useSphericalJoint(req(rope), req(card), [[0, 0, 0], [PIN_LOCAL.x, PIN_LOCAL.y, PIN_LOCAL.z]])
  return null
}

export function BadgeRig({ target, ready, debug = false }: { target: RefObject<HTMLButtonElement | null>, ready: () => void, debug?: boolean }) {
  const anchor = useRef<RapierRigidBody>(null), card = useRef<RapierRigidBody>(null)
  const ropes = useMemo(() => Array.from({ length: ROPE_BODIES }, () => ({ current: null as RapierRigidBody | null })), [])
  const anchorView = useRef<Group>(null), model = useRef<Group>(null)
  const ropeViews = useMemo(() => Array.from({ length: ROPE_BODIES }, () => ({ current: null as Group | null })), [])
  const ribbonNodes = useMemo(() => [anchorView, ...ropeViews], [ropeViews])
  const chain = useMemo<BodyRef[]>(() => [anchor, ...ropes], [ropes])
  const bodies = useMemo<BodyRef[]>(() => [...chain, card], [chain])
  const torsion = useMemo<TorsionState>(() => ({ twist: 0, rest: 0, torque: 0 }), [])
  useElasticStrap(chain, card, noop)
  useStrapTorsion(card, ropes, torsion)
  useBadgeInput(card, model, target, bodies, torsion)
  useEffect(() => { ready() }, [ready])
  return <>
    <RigidBody ref={anchor} type="fixed" position={[0, ANCHOR.y, 0]} colliders={false}><BallCollider args={[.055]} collisionGroups={ropeGroups} /><group ref={anchorView} /></RigidBody>
    {ropes.map((ref, i) => <RigidBody key={i} ref={r => { ref.current = r }} position={[.02 * (i + 1) / ROPE_BODIES * 3, ANCHOR.y - SEG_REST * (i + 1), 0]} colliders={false} linearDamping={1.65} angularDamping={2}>
      <BallCollider args={[.06]} mass={ROPE_MASS / ROPE_BODIES} collisionGroups={ropeGroups} /><group ref={ropeViews[i]} />
    </RigidBody>)}
    <RigidBody ref={card} position={[REST_CARD.x, REST_CARD.y, 0]} rotation={[0, -.16, -.035]} colliders={false} linearDamping={1.45} angularDamping={2.5}>
      <CuboidCollider args={[.97, 1.42, .03]} mass={CARD_MASS} collisionGroups={cardGroups} />
      <group ref={model}><BadgeModel /></group>
    </RigidBody>
    {ropes.map((_, i) => <RopeLink key={i} a={i ? ropes[i - 1] : anchor} b={ropes[i]} />)}
    <PinJoint rope={ropes[ROPE_BODIES - 1]} card={card} />
    <Ribbon joints={ribbonNodes} card={model} debug={debug} />
  </>
}
