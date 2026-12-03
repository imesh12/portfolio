import { Vector3 } from 'three'
import { mapReach, naturalLengths, stableStiffness, tangentStiffness, type SpringLaw } from './elasticMath'

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
// Development-only overrides used to compare configurations (?bodies=5&rope=3.1). Ignored in production builds.
const dev = (key: string, fallback: number) => {
  const v = import.meta.env.DEV ? Number(params.get(key)) : 0
  return Number.isFinite(v) && v > 0 ? v : fallback
}

/** Card-local clip pin (0,1.89,0) sits at this world height at rest. */
const REST_PIN_Y = 1.5
/** Total nominal rope length (anchor to clip pin). Longer than Phase 1's 2.34 so large sideways drags arc shallowly and keep the card in frame. */
export const ROPE_LENGTH = dev('rope', 4.2)
/** Fixed anchor, always above the visible frame (camera z=11, fov 25 shows y up to +-2.44); derived so the rest pose is independent of rope length. */
export const ANCHOR = new Vector3(0, REST_PIN_Y + ROPE_LENGTH, 0)
export const ROPE_BODIES = Math.round(dev('bodies', 6))
export const LINK = ROPE_LENGTH / ROPE_BODIES
/** Total rope-body mass; the card (0.68) must dominate so the strap follows it rather than dragging it. */
export const ROPE_MASS = 0.3
export const GRAVITY: [number, number, number] = [0, -40, 0]
export const CARD_MASS = 0.68
export const PIN_LOCAL = new Vector3(0, 1.89, 0)
/** Camera distance; `?camz=` (dev only) pulls back for wide evidence shots. */
export const CAMERA = { z: dev('camz', 11), fov: 25 }

// Strap torsion (torsional spring + damper acting on the card about the strap axis).
export const TORSION = { stiffness: dev('tk', 5.5), damping: dev('tc', 0.9), maxAngle: Math.PI }

/** Strap samples (shared by the renderer and the torsion solver so both measure the identical twist). */
export const STRAP_SAMPLES = 64
/** Strap end sits just inside the swivel loop in card-local space (loop spans y 1.80-1.90). Used by the ribbon and by torsion. */
export const CLIP_LOCAL = new Vector3(0, 1.855, 0)

// ------------------------------------------------------------------------------------------------
// Elasticity (TASK 002B). Development overrides are read ONLY when import.meta.env.DEV; production always uses the
// default preset. Every override is validated and clamped to a safe range.
// ------------------------------------------------------------------------------------------------
const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const devClamped = (key: string, fallback: number, lo: number, hi: number) => {
  if (!import.meta.env.DEV || !params.has(key)) return fallback
  const v = Number(params.get(key))
  return Number.isFinite(v) ? clampNum(v, lo, hi) : fallback
}

/** Experimental presets. K = whole-strap stiffness (force per unit of total extension, series-consistent), C = whole-strap
 *  end-to-end damping, P = progressive coefficient, emax = maximum total extension as a fraction of the nominal length. */
export const ELASTIC_PRESETS = {
  firm: { K: 85, C: 4.5, P: 1.5, emax: 0.15 },
  medium: { K: 60, C: 3.0, P: 2.0, emax: 0.35 },
  soft: { K: 35, C: 2.0, P: 2.5, emax: 0.5 },
} as const
export type ElasticPresetName = keyof typeof ELASTIC_PRESETS

const requestedPreset = import.meta.env.DEV ? params.get('preset') : null
const presetName: ElasticPresetName = requestedPreset && requestedPreset in ELASTIC_PRESETS ? (requestedPreset as ElasticPresetName) : 'medium'
const preset = ELASTIC_PRESETS[presetName]
const enabled = import.meta.env.DEV ? params.get('elastic') !== '0' : true

/** Measured in TASK 002B baseline: with the TASK 002 rig the strap hangs with a pin reach of 4.2671 (1.6 % beyond the nominal
 *  4.2) and a rendered ribbon centreline of 4.3021. The elastic strap is preloaded so that it rests at the SAME pose. */
export const BASELINE_REST_REACH = 4.2671
export const BASELINE_REST_RENDER_LENGTH = 4.3021

export const ELASTIC = {
  enabled,
  preset: presetName,
  /** Nominal total length the extension ratios refer to (4.2). */
  nominalLength: ROPE_LENGTH,
  /** Maximum total extension ratio; the hard limit is nominalLength * (1 + maxExtension). */
  maxExtension: devClamped('emax', preset.emax, 0.05, 0.8),
  /** Whole-strap stiffness K_total; per-segment stiffness is K_total * N so adding segments does not soften the band. */
  totalStiffness: devClamped('ek', preset.K, 5, 150),
  /** Whole-strap end-to-end damping coefficient. */
  totalDamping: devClamped('ec', preset.C, 0, 12),
  /** Progressive stiffness coefficient p. */
  progressive: devClamped('ep', preset.P, 0, 8),
  /** Fractional width loss at maximum extension (visual only; 0 disables). */
  widthContraction: enabled ? devClamped('enarrow', 0.12, 0, 0.3) : 0,
  /** Printed fabric follows the material (stretches with it) instead of keeping a constant print size. */
  materialTexture: enabled && (import.meta.env.DEV ? params.get('etex') !== '0' : true),
  /** Safety: per-segment tension saturates here (force units; about 11x the strap + card weight of 39). */
  maxTension: 450,
}

/** Fixed physics step. Elastic mode needs 1/240 s: the 0.05-mass rope nodes make an explicit spring of realistic stiffness
 *  unstable at 1/60 or 1/120 (omega*h >= 2, and the progressive law raises the tangent stiffness several-fold).
 *  Compatibility mode keeps the accepted 1/60 exactly. */
export const TIMESTEP = ELASTIC.enabled ? 1 / 240 : 1 / 60

const LINK_MASS = ROPE_MASS / ROPE_BODIES
/** Hard rope-joint limit per segment (safety limit). */
export const SEG_MAX = ELASTIC.enabled ? LINK * (1 + ELASTIC.maxExtension) : LINK
/** Equilibrium length of each rope segment under gravity. Elastic: the measured baseline sag; compat: the nominal LINK. */
export const SEG_REST = ELASTIC.enabled ? (LINK * BASELINE_REST_REACH) / ROPE_LENGTH : LINK

/**
 * Per-segment stiffness: K_total * N (N in series -> K_total), capped so that the WORST-CASE tangent stiffness (at the hard
 * limit, where the progressive term is largest) stays inside the explicit-integration stability bound for TIMESTEP.
 * The preload (natural lengths) depends on k, so the cap is found by a short fixed-point iteration.
 */
const kRequested = ELASTIC.totalStiffness * ROPE_BODIES
const kStable = stableStiffness(LINK_MASS, TIMESTEP)
const lawFor = (k: number): SpringLaw => ({ k, p: ELASTIC.progressive, xref: LINK * ELASTIC.maxExtension, maxTension: ELASTIC.maxTension })
let kSeg = kRequested
for (let it = 0; it < 8 && ELASTIC.enabled; it++) {
  const l0min = Math.min(...naturalLengths(ROPE_BODIES, SEG_REST, LINK_MASS, CARD_MASS, -GRAVITY[1], lawFor(kSeg)))
  const xHard = SEG_MAX - l0min
  kSeg = Math.min(kRequested, kStable / (tangentStiffness(xHard, { ...lawFor(1), k: 1 })))
}
export const SPRING_STIFFNESS_LIMITED = kSeg < kRequested - 1e-6
export const SPRING_LAW: SpringLaw = lawFor(kSeg)
/** Per-segment damping (stability-limited per step in the solver; the whole-strap damper provides the bounce damping). */
export const SEGMENT_DAMPING = ELASTIC.totalDamping * ROPE_BODIES

/** Sum of equilibrium segment lengths (anchor to the pin) and the matching card rest position. */
export const REST_REACH = SEG_REST * ROPE_BODIES
export const REST_CARD = { x: 0.07, y: ANCHOR.y - REST_REACH - PIN_LOCAL.y }
/** Natural (unstretched) length per segment: equilibrium length minus the gravity preload extension. */
export const SEG_NATURAL = ELASTIC.enabled ? naturalLengths(ROPE_BODIES, SEG_REST, LINK_MASS, CARD_MASS, -GRAVITY[1], SPRING_LAW) : Array.from({ length: ROPE_BODIES }, () => LINK)
export const UNSTRETCHED_LENGTH = SEG_NATURAL.reduce((a, b) => a + b, 0)
/** Hard reach of the pin (4.2 * (1 + maxExtension)). */
export const HARD_REACH = ELASTIC.enabled ? ROPE_LENGTH * (1 + ELASTIC.maxExtension) : ROPE_LENGTH
/** Drag mapping: identity up to `base`, then progressively harder, asymptote 2 % inside the hard limit. */
export const DRAG_REACH = ELASTIC.enabled
  ? { base: REST_REACH, extra: HARD_REACH * 0.98 - REST_REACH }
  : { base: ROPE_LENGTH * 0.995, extra: 0 }
export const dragReach = (r: number) => mapReach(r, DRAG_REACH.base, DRAG_REACH.extra)
