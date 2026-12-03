// TASK 002B elastic regression tests (default preset = medium). Numerical checks justify stability and bounds;
// they do NOT by themselves establish that the motion feels realistic (see the validation report).
import { test, expect, type Page } from '@playwright/test'
import { card, drag, elastic, finite, frames, probe, reachOf, ribbon, sweeps, trackErrors, waitReady, type Probe } from './helpers'

const shots = process.env.EVIDENCE_DIR ?? 'evidence/task-002b/final'
const MAX_TENSION = 450, STEP = 1 / 240
let err: ReturnType<typeof trackErrors>
test.beforeEach(async ({ page }) => {
  err = trackErrors(page)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/?inspect')
  await waitReady(page)
})
test.afterEach(() => err.expectNone())

/** Hold a pull; returns the probe while still held. */
const hold = async (page: Page, dx: number, dy: number) => { await drag(page, dx, dy, 36, false); await frames(page, 40); return probe(page) }
/** After a release, sample the reach every frame for n frames. */
async function recoil(page: Page, n: number) {
  const out: { reach: number, speed: number }[] = []
  for (let i = 0; i < n; i++) { await frames(page, 1); const p = await probe(page); out.push({ reach: reachOf(p), speed: p.speed }) }
  return out
}

test('E1 stable resting equilibrium reproduces the accepted rest pose and the designed tension profile', async ({ page }) => {
  await frames(page, 300)
  const p = await probe(page), e = await elastic(page), r = await ribbon(page)
  expect(e.enabled).toBe(true)
  expect(Math.abs(reachOf(p) - p.restReach)).toBeLessThan(0.02)
  expect(card(p)[1]).toBeGreaterThan(-0.47); expect(card(p)[1]).toBeLessThan(-0.445)
  expect(p.speed).toBeLessThan(0.1)                                   // engine end-of-step velocity incl. one gravity step ~0.06
  expect(Math.abs(e.tension[0] - 39.2)).toBeLessThan(3)               // top segment carries card + strap weight (0.98 x 40)
  for (let i = 1; i < e.tension.length; i++) expect(e.tension[i]).toBeLessThan(e.tension[i - 1]) // load decreases down the strap
  expect(e.tension.every(t => t > 20)).toBe(true)                     // preloaded: no segment is slack at rest
  expect(r.strain).toBeLessThan(0.01); expect(r.widthMax - r.widthMin).toBeLessThan(1e-4)
  expect(e.finite).toBe(true)
  await page.screenshot({ path: `${shots}/e1-rest.png` })
})

test('E2 a pull extends the strap beyond its nominal length (controlled extension)', async ({ page }) => {
  const p = await hold(page, 1500, 0), r = await ribbon(page)
  expect(reachOf(p)).toBeGreaterThan(p.ropeLength * 1.15)             // > 15 % beyond the nominal 4.2
  expect(reachOf(p)).toBeLessThan(p.hardReach)
  expect(r.length).toBeGreaterThan(4.301 * 1.15)                      // the rendered ribbon is physically longer
  expect(r.strain).toBeGreaterThan(0.15)
  await page.screenshot({ path: `${shots}/e2-horizontal-pull.png` }); await page.mouse.up()
})

test('E3 maximum extension safety limit holds under violent pulling', async ({ page }) => {
  test.setTimeout(120_000)
  await elasticReset(page)
  for (let i = 0; i < 6; i++) { await drag(page, (i % 2 ? -1 : 1) * 3000, (i % 3 - 1) * 900, 4, false); await frames(page, 8) ; await page.mouse.up(); await frames(page, 6) }
  const p = await probe(page), e = await elastic(page)
  expect(e.maxPinReach).toBeLessThan(p.hardReach * 1.01)
  // The pin reach (the user-visible limit) stays within 1 % of the hard limit. The summed segment length may exceed N x SEG_MAX a little:
  // Rapier's rope joint is a soft constraint under strong spring forces (observed up to ~4.6 %), so allow 8 %.
  expect(e.maxChainLength).toBeLessThan(p.hardReach * 1.08)
  expect(e.maxSegmentStretchRatio).toBeLessThan(1.8)                  // length / natural length of any segment
  expect(e.finite).toBe(true); expect(finite(p)).toBe(true)
})
const elasticReset = (page: Page) => page.evaluate(() => window.__elasticReset!())

test('E4 progressive resistance: tension rises monotonically and the pointer mapping gives diminishing returns', async ({ page }) => {
  test.setTimeout(120_000)
  const { center } = await probe(page)
  await page.mouse.move(center.x, center.y); await page.mouse.down()
  const samples: { reach: number, tension: number }[] = []
  for (const [dx, dy] of [[0, 25], [0, 60], [0, 110], [0, 180], [0, 270], [0, 380]]) { // pure vertical: pointer travel = raw reach change
    for (let i = 1; i <= 10; i++) { await page.mouse.move(center.x + dx * i / 10, center.y + dy * i / 10); await page.waitForTimeout(16) }
    await frames(page, 50)
    const p = await probe(page), e = await elastic(page)
    samples.push({ reach: reachOf(p), tension: Math.max(...e.tension) })
  }
  await page.mouse.up()
  test.info().annotations.push({ type: 'E4 samples', description: samples.map(x => `reach ${x.reach.toFixed(3)} T ${x.tension.toFixed(0)}`).join(' | ') })
  console.log('E4', samples.map(x => `${x.reach.toFixed(3)}/${x.tension.toFixed(0)}`).join(' '))
  for (let i = 1; i < samples.length; i++) { expect(samples[i].reach).toBeGreaterThanOrEqual(samples[i - 1].reach - 0.01); expect(samples[i].tension).toBeGreaterThanOrEqual(samples[i - 1].tension * 0.97) } // 3 %: tension plateaus as the pointer mapping saturates
  expect(samples.at(-1)!.tension).toBeGreaterThan(samples[0].tension * 1.5)   // clearly harder to hold when stretched
  // diminishing returns: equal-ish pointer steps buy less and less extension once past the knee (compare per pixel of pointer travel)
  const px = [25, 60, 110, 180, 270, 380], perPx = samples.slice(1).map((s, i) => (s.reach - samples[i].reach) / (px[i + 1] - px[i]))
  expect(perPx.at(-1)!).toBeLessThan(perPx[1] * 0.6)
})

test('E5 elastic contraction after release', async ({ page }) => {
  const p0 = await hold(page, 480, 380), R0 = reachOf(p0)
  expect(R0).toBeGreaterThan(p0.restReach * 1.1)
  await page.mouse.up()
  const series = await recoil(page, 60)                               // first second
  expect(Math.min(...series.map(s => s.reach))).toBeLessThan(R0 - 0.5)
  await page.screenshot({ path: `${shots}/e5-after-release.png` })
})

test('E6 controlled overshoot, bounce and settling (no endless or violent oscillation)', async ({ page }) => {
  test.setTimeout(120_000)
  const p0 = await hold(page, 480, 380), rest = p0.restReach
  await page.mouse.up()
  const s = await recoil(page, 700)
  const minReach = Math.min(...s.map(x => x.reach)), peak = Math.max(...s.map(x => x.speed))
  expect(rest - minReach).toBeGreaterThan(0.05)                       // a visible overshoot toward the anchor
  expect(rest - minReach).toBeLessThan(1.6)                           // ... but not a violent one
  let cross = 0, last = 0
  for (const x of s) { const e = x.reach - rest, sg = e > 0.03 ? 1 : e < -0.03 ? -1 : 0; if (sg && last && sg !== last) cross++; if (sg) last = sg }
  expect(cross).toBeGreaterThanOrEqual(2); expect(cross).toBeLessThan(20) // bounces, then stops
  expect(peak).toBeLessThan(20)
  const lastSecond = s.slice(-60)
  expect(Math.max(...lastSecond.map(x => Math.abs(x.reach - rest)))).toBeLessThan(0.05) // settled within 11 s
  const early = Math.max(...s.slice(60, 120).map(x => Math.abs(x.reach - rest)))
  const late = Math.max(...s.slice(-60).map(x => Math.abs(x.reach - rest)))
  expect(late).toBeLessThan(Math.max(early, 0.02))                    // amplitude decays
})

test('E7 repeated maximum-extension pulls stay finite, bounded and recover', async ({ page }) => {
  test.setTimeout(180_000)
  await elasticReset(page)
  for (let i = 0; i < 10; i++) {
    await drag(page, (i % 2 ? -1 : 1) * 1500, (i % 3 - 1) * 420, 12, false); await frames(page, 12)
    const p = await probe(page); expect(finite(p)).toBe(true)
    await page.mouse.up(); await frames(page, 25)
  }
  const e = await elastic(page), p0 = await probe(page)
  expect(e.finite).toBe(true)
  expect(e.maxTension).toBeLessThanOrEqual(MAX_TENSION + 1e-6)
  expect(e.maxImpulse).toBeLessThanOrEqual(MAX_TENSION * STEP * 1.01 + 1e-6) // per-step impulse = F dt with F <= Tmax
  expect(e.maxPinReach).toBeLessThan(p0.hardReach * 1.01)
  await frames(page, 700)
  const p = await probe(page)
  expect(Math.abs(reachOf(p) - p.restReach)).toBeLessThan(0.05); expect(p.speed).toBeLessThan(0.3)
})

test('E8 horizontal elastic dragging', async ({ page }) => {
  const p = await hold(page, 1400, 0)
  expect(reachOf(p)).toBeGreaterThan(p.restReach + 0.5); expect(card(p)[0]).toBeGreaterThan(2.5)
  await page.mouse.up()
})
test('E9 diagonal elastic dragging', async ({ page }) => {
  const p = await hold(page, -1000, 380)
  expect(reachOf(p)).toBeGreaterThan(p.restReach + 0.5); expect(card(p)[0]).toBeLessThan(-2)
  await page.screenshot({ path: `${shots}/e9-diagonal-pull.png` }); await page.mouse.up()
})
test('E10 vertical elastic dragging', async ({ page }) => {
  const p = await hold(page, 0, 700)
  expect(reachOf(p)).toBeGreaterThan(p.restReach + 0.3); expect(card(p)[1]).toBeLessThan(-0.6) // pulled down below the rest height (-0.457); the progressive mapping limits how far
  await page.mouse.up()
})

test('E11 geometry stays valid while stretched: finite, width within design, ends keep full width, aligned to the card', async ({ page }) => {
  let wMin = Infinity, wMax = 0, tw = 0, res = 0
  for (const [dx, dy] of [[1400, 0], [-1000, 380], [0, 700]]) {
    await hold(page, dx, dy)
    for (let k = 0; k < 4; k++) { await frames(page, 6); const r = await ribbon(page); expect(r.finite).toBe(true); wMin = Math.min(wMin, r.widthMin); wMax = Math.max(wMax, r.widthMax); tw = Math.max(tw, r.maxLocalTwist); res = Math.max(res, r.endResidual) }
    await page.mouse.up(); await frames(page, 200)
  }
  expect(wMax).toBeLessThan(0.2705); expect(wMax).toBeGreaterThan(0.2695)   // anchor/clip ends keep the design width
  expect(wMin).toBeGreaterThan(0.27 * 0.88 - 0.004); expect(wMin).toBeLessThan(0.27 * 0.95) // narrowing is real but restrained (<= ~12 %)
  expect(res).toBeLessThan(0.08); expect(tw).toBeLessThan(0.25)
})

test('E12 texture coordinates stay continuous and the print stays attached to the material', async ({ page }) => {
  await frames(page, 200)
  const rest = await ribbon(page)
  expect(rest.vMonotone).toBe(true)
  for (const [dx, dy] of [[1400, 0], [0, 700]]) {
    await hold(page, dx, dy); await frames(page, 6)
    const r = await ribbon(page)
    expect(r.strain).toBeGreaterThan(0.15)
    expect(r.vMonotone).toBe(true); expect(r.vStepRatio).toBeLessThan(1.02)    // even, jump-free progression along the strap
    expect(Math.abs(r.vEnd - rest.vEnd)).toBeLessThan(0.02 * Math.abs(rest.vEnd)) // material coordinate at the clip is unchanged by stretch
    await page.mouse.up(); await frames(page, 200)
  }
})

test('E13 strap end stays aligned to the connector while stretched and during recoil', async ({ page }) => {
  await hold(page, 1400, 0)
  let worst = 0
  await page.mouse.up()
  for (let i = 0; i < 90; i++) { await frames(page, 2); worst = Math.max(worst, (await ribbon(page)).endResidual) }
  expect(worst).toBeLessThan(0.08)
})

test('E14 repeated sweeps while stretched do not accumulate twist', async ({ page }) => {
  test.setTimeout(150_000)
  for (let i = 0; i < 4; i++) { await drag(page, (i % 2 ? -1 : 1) * 1300, 150, 24, false); await frames(page, 20); await page.mouse.up(); await frames(page, 30) }
  await sweeps(page); await frames(page, 500)
  const p = await probe(page), r = await ribbon(page)
  expect(Math.abs(r.twist)).toBeLessThan(Math.PI + 0.15)
  expect(Math.abs(r.twist - p.torsion.twist)).toBeLessThan(0.15)
  expect(r.maxLocalTwist).toBeLessThan(0.12)
})

test('E15 reset while the strap is still stretched and recoiling restores a clean rest state', async ({ page }) => {
  const p0 = await hold(page, 1400, 0)
  expect(reachOf(p0)).toBeGreaterThan(p0.restReach * 1.1) // clearly stretched at the moment of release (checked while held: after release the recoil starts within a frame or two)
  await page.mouse.up()
  await page.getByRole('button', { name: 'Reset badge' }).click() // pressed immediately, i.e. during the recoil
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 2)
  await frames(page, 300)
  const p = await probe(page), e = await elastic(page)
  expect(p.dragging).toBe(false); expect(p.dynamic).toBe(true)
  expect(Math.abs(reachOf(p) - p.restReach)).toBeLessThan(0.03)
  expect(Math.abs(p.torsion.twist)).toBeLessThan(0.1); expect(e.finite).toBe(true)
})

test('E16 pointer cancellation while stretched releases cleanly and the strap recoils', async ({ page }) => {
  const p0 = await hold(page, 1200, 300), R0 = reachOf(p0)
  await page.evaluate(() => document.querySelector('.badge-target')!.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })))
  await frames(page, 30)
  const p = await probe(page)
  expect(p.dragging).toBe(false); expect(p.dynamic).toBe(true)
  expect(reachOf(p)).toBeLessThan(R0 - 0.3)
  await page.mouse.up()
})

test('E17 finite positions, velocities and forces through a stress sequence', async ({ page }) => {
  test.setTimeout(150_000)
  let worstSpeed = 0
  for (let i = 0; i < 6; i++) {
    await drag(page, (i % 2 ? -1 : 1) * 2500, 700 - 250 * i, 5, false)
    for (let k = 0; k < 10; k++) { await frames(page, 3); const p = await probe(page), e = await elastic(page); expect(finite(p)).toBe(true); expect(e.finite).toBe(true); expect(e.tension.every(t => Number.isFinite(t) && t >= 0 && t <= MAX_TENSION + 1e-6)).toBe(true); worstSpeed = Math.max(worstSpeed, p.speed) }
    await page.mouse.up(); await frames(page, 20)
  }
  expect(worstSpeed).toBeLessThan(40)
  expect((await ribbon(page)).finite).toBe(true)
})

test('E18 configuration sanity: stability bound, series stiffness, hard limits', async ({ page }) => {
  const c = (await elastic(page)).config as Record<string, number | boolean | string>
  const link = 4.2 / 6, xref = link * (c.maxExtension as number), xHard = (c.segmentHardMax as number) - (c.naturalSegment0 as number)
  const tangent = (c.segmentStiffness as number) * (1 + (2 * (c.progressive as number) * xHard) / xref)
  const bound = ((1.7 / (c.timestep as number)) ** 2 * 0.05) / 4
  expect(tangent).toBeLessThanOrEqual(bound * 1.001)                   // worst-case tangent stiffness inside the explicit stability bound
  expect(c.timestep as number).toBeCloseTo(1 / 240, 9)
  expect(c.hardReach as number).toBeCloseTo(4.2 * (1 + (c.maxExtension as number)), 6)
  expect(c.restReach as number).toBeCloseTo(4.2671, 4)
  expect(c.unstretchedLength as number).toBeLessThan(c.restReach as number) // preloaded: natural length < rest length
  expect(c.maxTension).toBe(MAX_TENSION)
})

test('E19 elastic rendering lifecycle: hidden tab pauses frames AND physics steps, then resumes', async ({ page }) => {
  const set = (h: boolean) => page.evaluate(v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')) }, h)
  const steps = () => page.evaluate(() => window.__physicsMs!.steps)
  await set(true); await page.waitForTimeout(300)
  const a = await probe(page), sa = await steps(); await page.waitForTimeout(600); const b = await probe(page), sb = await steps()
  expect(b.frames - a.frames).toBeLessThanOrEqual(2); expect(sb).toBe(sa)
  await set(false); await frames(page, 10)
  expect(finite(await probe(page))).toBe(true)
})

test('E20 back face remains reachable while elastic (keyboard flip = one half twist)', async ({ page }) => {
  test.setTimeout(90_000)
  await page.locator('.badge-target').focus(); await page.keyboard.press('Enter')
  await frames(page, 360)
  const p: Probe = await probe(page), r = await ribbon(page)
  expect(Math.cos(Math.atan2(2 * (card(p)[6] * card(p)[4] + card(p)[3] * card(p)[5]), 1 - 2 * (card(p)[4] ** 2 + card(p)[3] ** 2)))).toBeLessThan(-0.9)
  expect(Math.abs(Math.abs(r.twist) - Math.PI)).toBeLessThan(0.2)
  await page.screenshot({ path: `${shots}/e20-back-face.png` })
})
