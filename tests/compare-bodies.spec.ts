// Measurement harness (TASK 002E): same total rope length, different rope-body counts. Not a pass/fail test.
import { test, type Page } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'

type P = { frames: number, center: { x: number, y: number }, bodies: number[][], speed: number, link: number }
const probe = (page: Page) => page.evaluate(() => window.__badge!()) as Promise<P>
const out = 'evidence/task-002b/experiments/body-count'
mkdirSync(out, { recursive: true })

for (const n of (process.env.BODIES ?? '0').split(',').map(Number)) {
  test(`bodies=${n}`, async ({ page }) => {
    test.skip(!n, 'measurement harness: set BODIES=4,6,8')
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.goto(`/?inspect&bodies=${n}`)
    await page.waitForFunction(() => window.__badge && window.__badge().frames > 60, null, { timeout: 60_000 })
    const r: Record<string, unknown> = { bodies: n }
    r.link = (await probe(page)).link
    const { center } = await probe(page)
    await page.mouse.move(center.x, center.y); await page.mouse.down()
    let maxStretch = 0, maxStep = 0, maxTwist = 0, rib = 0, ribN = 0
    const sample = async () => {
      const p = await probe(page)
      for (let i = 2; i < p.bodies.length - 1; i++) { // rope-rope links (index 1.. are ropes; 0 is anchor)
        const a = p.bodies[i], b = p.bodies[i - 1]
        maxStretch = Math.max(maxStretch, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / p.link)
      }
      const d = await page.evaluate(() => window.__ribbon)
      if (d) { maxStep = Math.max(maxStep, d.maxLocalTwist); maxTwist = Math.max(maxTwist, Math.abs(d.twist)); rib += d.updateMs; ribN++ }
      return p
    }
    for (let i = 1; i <= 8; i++) { await page.mouse.move(center.x + 560 * i / 8, center.y + 90 * i / 8); await page.waitForTimeout(16); await sample() }
    await page.waitForTimeout(250); await sample()
    await page.screenshot({ path: `${out}/n${n}-diagonal-held.png` })
    await page.mouse.up()
    let calm = 0, settle = -1
    const f0 = (await probe(page)).frames
    for (let k = 0; k < 600 && settle < 0; k++) {
      await page.waitForTimeout(33)
      const p = await sample()
      calm = p.speed < 0.05 ? calm + 1 : 0
      if (calm >= 15) settle = p.frames - f0
    }
    r.settleFrames = settle
    r.maxLinkStretchRatio = +maxStretch.toFixed(4); r.maxLocalTwistRad = +maxStep.toFixed(4); r.maxAbsTwistRad = +maxTwist.toFixed(3)
    r.ribbonUpdateMsMean = +(rib / ribN).toFixed(4)
    r.physicsMs = await page.evaluate(() => window.__physicsMs)
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${out}/n${n}-rest-closeup.png`, clip: { x: 540, y: 255, width: 360, height: 300 } })
    writeFileSync(`${out}/n${n}.json`, JSON.stringify(r, null, 2)); console.log(JSON.stringify(r))
  })
}
