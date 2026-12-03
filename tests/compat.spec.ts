// Non-elastic compatibility mode (?elastic=0): the ORIGINAL, strict TASK 002 assertions, unchanged in intent.
// Proves the accepted behaviour is still reproducible and that elasticity is a pure addition.
import { test, expect } from '@playwright/test'
import { card, drag, elastic, finite, frames, pin, probe, reachOf, ribbon, sweeps, trackErrors, waitReady } from './helpers'

let err: ReturnType<typeof trackErrors>
test.beforeEach(async ({ page }) => {
  err = trackErrors(page)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/?inspect&elastic=0')
  await waitReady(page)
})
test.afterEach(() => err.expectNone())

test('C0 compat mode is really inelastic: flag off, nominal geometry, 1/60 step', async ({ page }) => {
  await frames(page, 120)
  const p = await probe(page)
  expect(p.elastic).toBe(false); expect(p.maxExtension).toBe(0); expect(p.hardReach).toBeCloseTo(p.ropeLength, 6)
  expect((await elastic(page)).enabled).toBe(false)
  // 1/60 s: exactly one physics step per rendered frame on average
  const steps = () => page.evaluate(() => window.__physicsMs!.steps)
  const a = await probe(page), sa = await steps(); await frames(page, 120); const b = await probe(page), sb = await steps()
  // ~1 step per frame at 1/60 s. Frame-pacing jitter adds a few catch-up steps (measured up to 1.067), so use a band that still
  // separates 1/60 (~1) from 1/120 (~2) and 1/240 (~4), which is what this assertion is for.
  const perFrame = (sb - sa) / (b.frames - a.frames)
  expect(perFrame).toBeGreaterThan(0.9); expect(perFrame).toBeLessThan(1.3)
})

test('C1 accepted rest pose is preserved (pin reach 4.267, card y -0.457, quiet)', async ({ page }) => {
  await frames(page, 240)
  const p = await probe(page)
  expect(reachOf(p)).toBeGreaterThan(4.25); expect(reachOf(p)).toBeLessThan(4.285)
  expect(card(p)[1]).toBeGreaterThan(-0.47); expect(card(p)[1]).toBeLessThan(-0.445)
  expect(p.speed).toBeLessThan(0.02)
})

test('C2 (TASK 002 test 2-3) a pull never takes the pin beyond the rope length', async ({ page }) => {
  await frames(page, 90)
  await drag(page, 0, 120, 12, false)
  const p = await probe(page), [px, py, pz] = pin(p)
  expect(Math.hypot(px, py - p.bodies[0][1], pz)).toBeLessThan(p.ropeLength + 0.15)
  await page.mouse.up()
})

test('C3 (TASK 002 test 5) rope links stay within 1.25 x nominal during repeated interaction', async ({ page }) => {
  for (let i = 0; i < 12; i++) {
    await drag(page, (i % 2 ? -1 : 1) * (120 + 20 * i), (i % 3 - 1) * 60, 6); await frames(page, 4)
    expect(finite(await probe(page))).toBe(true)
  }
  const p = await probe(page)
  for (let i = 1; i < p.bodies.length - 1; i++) expect(Math.hypot(...[0, 1, 2].map(k => p.bodies[i][k] - p.bodies[i - 1][k]))).toBeLessThan(p.link * 1.25)
})

test('C4 (TASK 002 R3) ribbon width is constant to 1e-4 and the strap stays aligned', async ({ page }) => {
  test.setTimeout(120_000)
  let wMin = Infinity, wMax = 0, res = 0, tw = 0
  for (let i = 0; i < 6; i++) {
    await drag(page, (i % 2 ? -1 : 1) * 450, (i % 3 - 1) * 90, 10)
    for (let k = 0; k < 5; k++) { await frames(page, 6); const r = await ribbon(page); expect(r.finite).toBe(true); wMin = Math.min(wMin, r.widthMin); wMax = Math.max(wMax, r.widthMax); res = Math.max(res, r.endResidual); tw = Math.max(tw, r.maxLocalTwist) }
  }
  expect(wMax - wMin).toBeLessThan(1e-4); expect(wMin).toBeGreaterThan(0.265); expect(wMax).toBeLessThan(0.275)
  expect(res).toBeLessThan(0.08); expect(tw).toBeLessThan(0.25)
})

test('C5 (TASK 002 R4) large drags reach 97-102 % of the rope length and recover', async ({ page }) => {
  test.setTimeout(150_000)
  const rest = card(await probe(page))
  for (const [dx, dy, minX] of [[900, 0, 2.0], [-900, 0, 2.0], [800, -260, 2.0], [-800, 260, 1.2]]) {
    await drag(page, dx, dy, 30, false); await frames(page, 15)
    const p = await probe(page), [px, py, pz] = pin(p), reach = Math.hypot(px, py - p.bodies[0][1], pz)
    expect(Math.abs(card(p)[0] - rest[0]), `${dx},${dy}`).toBeGreaterThan(minX)
    expect(reach).toBeLessThan(p.ropeLength * 1.02); expect(reach).toBeGreaterThan(p.ropeLength * 0.97)
    await page.mouse.up(); await frames(page, 20)
  }
  await frames(page, 420)
  const p = await probe(page); expect(Math.abs(card(p)[0] - rest[0])).toBeLessThan(0.5); expect(p.speed).toBeLessThan(0.3)
})

test('C6 (TASK 002 R2) twist stays bounded after aggressive sweeps', async ({ page }) => {
  test.setTimeout(120_000)
  await sweeps(page); await frames(page, 300)
  const p = await probe(page), r = await ribbon(page)
  expect(Math.abs(r.twist)).toBeLessThan(Math.PI + 0.15); expect(Math.abs(r.twist - p.torsion.twist)).toBeLessThan(0.15); expect(r.maxLocalTwist).toBeLessThan(0.12)
})

test('C7 hidden-tab pause still stops frames and physics steps in compat mode', async ({ page }) => {
  const set = (h: boolean) => page.evaluate(v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')) }, h)
  await set(true); await page.waitForTimeout(300)
  const steps = () => page.evaluate(() => window.__physicsMs!.steps)
  const a = await probe(page), sa = await steps(); await page.waitForTimeout(600); const b = await probe(page), sb = await steps()
  expect(b.frames - a.frames).toBeLessThanOrEqual(2); expect(sb).toBe(sa) // engine-wide step counter (the probe's physicsSteps only counts drag steps)
  await set(false); await frames(page, 10)
})
