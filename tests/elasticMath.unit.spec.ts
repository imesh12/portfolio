// Pure-math tests of the elastic law, preload solver, series consistency and the pointer reach mapping (no browser, no engine).
import { test, expect } from '@playwright/test'
import { extensionFor, mapReach, naturalLengths, stableStiffness, staticTension, tangentStiffness, tension, type SpringLaw } from '../src/badge/elasticMath'

const law = (over: Partial<SpringLaw> = {}): SpringLaw => ({ k: 348, p: 2, xref: (4.2 / 6) * 0.35, maxTension: 450, ...over })

test('tension is tension-only: zero for slack or zero extension, positive and monotone when stretched', () => {
  const l = law()
  expect(tension(-0.5, l)).toBe(0); expect(tension(0, l)).toBe(0); expect(tension(NaN, l)).toBe(0)
  let prev = 0
  for (let x = 0.001; x < 1.5; x += 0.001) { const t = tension(x, l); expect(t).toBeGreaterThanOrEqual(prev); prev = t }
  expect(tension(0.0001, l)).toBeLessThan(0.1) // continuous at the origin: no force jump when the strap first goes taut
})

test('progressive resistance: stiffer at larger extension, smoothly, never above the saturation tension', () => {
  const l = law()
  const slope = (x: number) => (tension(x + 1e-4, l) - tension(x, l)) / 1e-4
  expect(slope(0.2)).toBeGreaterThan(slope(0.05) * 1.3)  // harder to pull further
  expect(tension(10, l)).toBeLessThanOrEqual(l.maxTension) // saturates (no unbounded energy)
  let maxJump = 0, last = 0
  for (let x = 0; x < 1.5; x += 0.0005) { const t = tension(x, l); maxJump = Math.max(maxJump, Math.abs(t - last)); last = t }
  expect(maxJump).toBeLessThan(2) // no force discontinuity at 0.0005 resolution
})

test('tangent stiffness is bounded as documented (explicit integrator sees k (1 + 2 p x / xref))', () => {
  const l = law({ maxTension: 1e9 }) // unsaturated, so the closed form applies
  for (const x of [0, 0.05, 0.1, 0.3]) {
    const numeric = (tension(x + 1e-6, l) - tension(Math.max(0, x - 1e-6), l)) / (x ? 2e-6 : 1e-6)
    expect(numeric).toBeCloseTo(tangentStiffness(x, l), 0)
  }
})

test('preload: every segment rests at the requested length under its own static tension', () => {
  const l = law(), n = 6, eq = (4.2 / 6) * (4.2671 / 4.2)
  const l0 = naturalLengths(n, eq, 0.05, 0.68, 40, l)
  l0.forEach((len, i) => {
    expect(tension(eq - len, l)).toBeCloseTo(staticTension(i + 1, n, 0.05, 0.68, 40), 3)
    expect(len).toBeGreaterThan(0); expect(len).toBeLessThan(eq)
  })
  expect(staticTension(1, n, 0.05, 0.68, 40)).toBeCloseTo(39.2, 6)
  expect(staticTension(6, n, 0.05, 0.68, 40)).toBeCloseTo(29.2, 6)
})

test('extensionFor inverts tension (including progressive and saturating regimes)', () => {
  const l = law()
  for (const T of [1, 10, 39.2, 120, 300, 440]) expect(tension(extensionFor(T, l), l)).toBeCloseTo(T, 3)
})

test('series consistency: the same whole-strap stiffness gives the same total extension for 3, 6 and 9 segments', () => {
  const K = 60, W = 39.2, total = (n: number) => { // linear law, uniform load W
    const k = K * n; return n * extensionFor(W, { k, p: 0, xref: 1, maxTension: 1e9 })
  }
  const base = total(6)
  expect(total(3)).toBeCloseTo(base, 6); expect(total(9)).toBeCloseTo(base, 6)
  expect(base).toBeCloseTo(W / K, 6)
})

test('stability bound scales with node mass and the square of the step', () => {
  expect(stableStiffness(0.05, 1 / 240)).toBeCloseTo(stableStiffness(0.05, 1 / 120) * 4, 6)
  expect(stableStiffness(0.1, 1 / 240)).toBeCloseTo(stableStiffness(0.05, 1 / 240) * 2, 6)
  // omega_max h = 2 sqrt(k/m) h must stay below 2 with the documented margin
  const m = 0.05, h = 1 / 240, k = stableStiffness(m, h)
  expect(2 * Math.sqrt(k / m) * h).toBeLessThan(2)
})

test('pointer reach mapping: identity to the knee, slope 1 at the knee, saturating, never past the limit, plain clamp when extra = 0', () => {
  const base = 4.2671, extra = 5.67 * 0.98 - base
  expect(mapReach(3, base, extra)).toBe(3); expect(mapReach(base, base, extra)).toBe(base)
  expect((mapReach(base + 1e-6, base, extra) - base) / 1e-6).toBeCloseTo(1, 3) // responsive: slope 1 at the knee
  let prev = base, prevStep = Infinity
  for (let r = base + 0.1; r < 60; r += 0.1) {
    const m = mapReach(r, base, extra)
    expect(m).toBeGreaterThan(prev - 1e-12); expect(m).toBeLessThan(base + extra + 1e-9)
    const step = m - prev; expect(step).toBeLessThanOrEqual(prevStep + 1e-9) // progressively harder
    prev = m; prevStep = step
  }
  expect(mapReach(1000, base, extra)).toBeLessThanOrEqual(base + extra + 1e-9)
  expect(mapReach(7, 4.179, 0)).toBe(4.179) // compatibility: the old clamp
})
