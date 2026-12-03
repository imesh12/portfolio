/**
 * Pure elastic-strap math (no engine, no DOM): the tension law, the rest-preload solver and the pointer reach mapping.
 * Units are simulation units (world units, mass units, seconds); forces are mass * unit / s^2.
 *
 * Spring law per segment (tension only, never compression):
 *   raw(x)  = k x (1 + p x / xref)                x = length - naturalLength > 0   (progressive: tangent stiffness k (1 + 2 p x / xref))
 *   T(x)    = Tmax tanh(raw(x) / Tmax)            smooth saturation: no kink, force can never exceed Tmax
 */
export interface SpringLaw {
  /** Segment stiffness, force per unit length (k_seg = N * K_total so N segments in series give K_total). */
  k: number
  /** Progressive coefficient p >= 0 (0 = linear). */
  p: number
  /** Reference extension (per segment) at which the progressive term equals p. */
  xref: number
  /** Saturation tension (force units). */
  maxTension: number
}

export const tension = (x: number, law: SpringLaw) => {
  if (!(x > 0)) return 0
  return law.maxTension * Math.tanh((law.k * x * (1 + (law.p * x) / law.xref)) / law.maxTension)
}

/** Inverse of `tension`: the extension that carries tension T (Newton on the progressive quadratic). */
export function extensionFor(T: number, law: SpringLaw) {
  if (!(T > 0)) return 0
  const t = Math.min(T, law.maxTension * 0.999)
  const raw = law.maxTension * Math.atanh(t / law.maxTension)
  let x = raw / law.k
  for (let i = 0; i < 30; i++) {
    const f = law.k * x * (1 + (law.p * x) / law.xref) - raw
    const df = law.k * (1 + (2 * law.p * x) / law.xref)
    const nx = x - f / df
    if (Math.abs(nx - x) < 1e-12) { x = nx; break }
    x = nx
  }
  return x
}

/**
 * Static tension in segment i (1 = top) of an N-segment strap hanging under gravity g:
 * it carries the card plus every rope body below it.
 */
export const staticTension = (i: number, n: number, ropeMass: number, cardMass: number, g: number) => g * (cardMass + (n - i + 1) * ropeMass)

/** Natural (unstretched) length of each segment so that the strap rests at `equilibriumSegmentLength` under gravity (the "preload"). */
export function naturalLengths(n: number, equilibriumSegmentLength: number, ropeMass: number, cardMass: number, g: number, law: SpringLaw) {
  return Array.from({ length: n }, (_, k) => equilibriumSegmentLength - extensionFor(staticTension(k + 1, n, ropeMass, cardMass, g), law))
}

/**
 * Largest explicit-Euler stable segment stiffness for a chain of equal nodes of mass `nodeMass` at step `h`:
 * the highest mode has omega^2 = 4 k / m and the scheme is stable for omega h < 2; `factor` (< 2) keeps a margin.
 */
export const stableStiffness = (nodeMass: number, h: number, factor = 1.7) => (factor / h) ** 2 * nodeMass / 4

/**
 * Pointer-to-target reach mapping for the kinematic card. Identity up to `base` (the strap's own length), then a smooth
 * saturating curve with slope 1 at `base` (no discontinuity, responsive at first) that approaches base + `extra`
 * asymptotically: progressively harder to pull, never beyond the hard limit. extra = 0 reproduces a plain clamp at `base`.
 */
export function mapReach(r: number, base: number, extra: number) {
  if (r <= base) return r
  if (!(extra > 0)) return base
  return base + extra * Math.tanh((r - base) / extra)
}

/** Worst-case tangent stiffness of the law at extension x (what the explicit integrator actually sees). */
export const tangentStiffness = (x: number, law: SpringLaw) => law.k * (1 + (2 * law.p * Math.max(0, x)) / law.xref)
