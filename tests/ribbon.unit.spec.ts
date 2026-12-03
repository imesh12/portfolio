// Pure-math regression tests for the ribbon frame solver (no browser). They target the confirmed root cause:
// an unbounded twist angle rendered along the whole strap, plus frame / arc-length stability.
import { test, expect } from '@playwright/test'
import { Vector3 } from 'three'
import { RibbonFrames } from '../src/badge/ribbonMath'

const S = 64
function hanging(controls = 6, offsetX = 0) {
  const f = new RibbonFrames(controls, S)
  for (let i = 0; i < controls; i++) f.controls[i].set(offsetX * i / controls, 4.6 - (3.1 * i) / (controls - 1), 0)
  return f
}
const side = (angle: number) => new Vector3(Math.cos(angle), 0, -Math.sin(angle)) // card X axis after yaw `angle` about +Y

test('all outputs finite, unit length and orthogonal at rest', () => {
  const f = hanging(); f.update(side(0))
  expect(f.degenerate).toBe(false)
  for (let i = 0; i <= S; i++) {
    for (const v of [f.centers[i], f.tangents[i], f.sides[i], f.normals[i]]) expect([v.x, v.y, v.z].every(Number.isFinite)).toBe(true)
    expect(f.tangents[i].length()).toBeCloseTo(1, 5); expect(f.sides[i].length()).toBeCloseTo(1, 5); expect(f.normals[i].length()).toBeCloseTo(1, 5)
    expect(Math.abs(f.tangents[i].dot(f.sides[i]))).toBeLessThan(1e-5)
    expect(Math.abs(f.tangents[i].dot(f.normals[i]))).toBeLessThan(1e-5)
    expect(Math.abs(f.sides[i].dot(f.normals[i]))).toBeLessThan(1e-5)
  }
})

test('no artificial twist at rest: hanging strap with an untwisted card has zero twist and no frame change', () => {
  const f = hanging(); f.update(side(0))
  expect(Math.abs(f.twist)).toBeLessThan(1e-6)
  expect(f.maxLocalTwist()).toBeLessThan(1e-5)
})

test('rotation-minimising frames: a strongly bent, untwisted strap has smooth, bounded frame steps', () => {
  const f = new RibbonFrames(7, S)
  // a swung diagonal arc, like a large drag
  const pts = [[0, 4.6, 0], [0.4, 3.9, 0.1], [1.1, 3.2, 0.2], [1.9, 2.6, 0.15], [2.6, 2.1, 0.1], [3.0, 1.6, 0], [3.2, 1.2, -0.1]]
  pts.forEach((p, i) => f.controls[i].set(p[0], p[1], p[2]))
  // choose the target so that the end twist is whatever the transported frame says (no residual)
  f.update(new Vector3(1, 0, 0)); const free = f.twist
  f.reset(); f.update(new Vector3(1, 0, 0))
  expect(f.maxLocalTwist()).toBeLessThan(0.05)          // bending adds no twist: adjacent samples differ by < 3 deg after transport
  expect(Math.abs(free)).toBeLessThan(Math.PI)          // bending alone never produces a full turn
})

test('twist is continuous through rotations and tracks real turns', () => {
  const f = hanging(); f.update(side(0))
  let prev = 0, maxJump = 0
  for (let a = 0; a <= Math.PI * 4; a += 0.2) {
    f.update(side(a)); maxJump = Math.max(maxJump, Math.abs(f.twist - prev)); prev = f.twist
  }
  expect(maxJump).toBeLessThan(0.21)                    // never jumps: no flips, no wrapping artefacts
  expect(Math.abs(prev)).toBeGreaterThan(Math.PI * 3.9) // two real turns remain two real turns (physical twisting still possible)
})

test('a 180 degree card rotation produces ONE half twist, not several turns', () => {
  const f = hanging(); f.update(side(0))
  for (let a = 0; a <= Math.PI; a += 0.1) f.update(side(a))
  f.update(side(Math.PI))
  expect(Math.abs(f.twist)).toBeGreaterThan(Math.PI - 0.05)
  expect(Math.abs(f.twist)).toBeLessThan(Math.PI + 0.05)
})

test('twist is distributed linearly in arc length and the end matches the card', () => {
  const f = hanging(); f.update(side(0))
  for (let a = 0; a <= 1.2; a += 0.1) f.update(side(a))
  f.update(side(1.2))
  const angleAt = (i: number) => {
    // angle of sides[i] about the tangent, relative to the untwisted frame (same solver with the card at 0 twist)
    const g = hanging(); g.update(side(0)); const r = g.sides[i]
    const cross = new Vector3().crossVectors(r, f.sides[i]).dot(f.tangents[i])
    return Math.atan2(cross, r.dot(f.sides[i]))
  }
  expect(angleAt(S / 2)).toBeCloseTo(f.twist / 2, 1)
  expect(angleAt(S)).toBeCloseTo(f.twist, 1)
  expect(angleAt(0)).toBeCloseTo(0, 3)
})

test('arc-length sampling is uniform (no clustering that would pinch twists or stretch the texture)', () => {
  const f = hanging(6, 1.2); f.update(side(0.4))
  const mean = f.length / S
  for (let i = 1; i <= S; i++) {
    const d = f.centers[i].distanceTo(f.centers[i - 1])
    expect(d / mean).toBeGreaterThan(0.9); expect(d / mean).toBeLessThan(1.1)
  }
  for (let i = 1; i <= S; i++) expect(f.arc[i]).toBeGreaterThan(f.arc[i - 1])
})

test('degenerate and hairpin inputs never produce NaN', () => {
  const same = new RibbonFrames(4, S); same.controls.forEach(p => p.set(1, 1, 1)); same.update(new Vector3(1, 0, 0))
  expect(same.degenerate).toBe(true)
  const hairpin = new RibbonFrames(5, S)
  ;[[0, 4, 0], [0, 2, 0], [0, 4, 0.0001], [0.0001, 2, 0], [0, 4, 0]].forEach((p, i) => hairpin.controls[i].set(p[0], p[1], p[2]))
  hairpin.update(new Vector3(1, 0, 0))
  if (!hairpin.degenerate) for (let i = 0; i <= S; i++) for (const v of [hairpin.sides[i], hairpin.normals[i], hairpin.centers[i]]) expect([v.x, v.y, v.z].every(Number.isFinite)).toBe(true)
})

test('reset clears twist history', () => {
  const f = hanging(); for (let a = 0; a <= 7; a += 0.2) f.update(side(a))
  expect(Math.abs(f.twist)).toBeGreaterThan(5)
  f.reset(); f.update(side(0))
  expect(Math.abs(f.twist)).toBeLessThan(1e-6)
})

test('no per-update allocation growth', () => {
  const f = hanging(); f.update(side(0))
  expect(typeof global.gc, 'run with --expose-gc (set in playwright.config.ts)').toBe('function')
  const heap = () => process.memoryUsage().heapUsed
  for (let i = 0; i < 2000; i++) f.update(side(i * 0.01)) // warm up
  global.gc!(); const before = heap()
  for (let i = 0; i < 20000; i++) f.update(side(i * 0.003))
  global.gc!(); const after = heap()
  expect(after - before).toBeLessThan(1024 * 1024) // after a forced GC, 20000 updates retain < 1 MB
})
