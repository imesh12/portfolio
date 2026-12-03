// TASK 002B evidence capture (opt-in: EVIDENCE=1). Writes under $EVIDENCE_DIR (default evidence/task-002b/final/).
import { test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { card, elastic, frames, probe, reachOf, ribbon, yaw } from './helpers'

const dir = process.env.EVIDENCE_DIR ?? 'evidence/task-002b/final'
mkdirSync(dir, { recursive: true })
test.use({ video: { mode: 'on', size: { width: 1280, height: 853 } }, viewport: { width: 1280, height: 853 } })

const log: Record<string, unknown> = {}
async function note(page: Page, name: string) {
  const p = await probe(page), r = await ribbon(page), e = await elastic(page)
  log[name] = { pinReach: +reachOf(p).toFixed(3), extensionVsNominal: +(reachOf(p) / p.ropeLength - 1).toFixed(3), ribbonLength: +r.length.toFixed(3), strain: +r.strain.toFixed(3),
    widthMin: +r.widthMin.toFixed(3), maxTension: +Math.max(...e.tension).toFixed(1), cardYawDeg: +(yaw(p) * 180 / Math.PI).toFixed(1), speed: +p.speed.toFixed(2) }
}
/** Move the held pointer along (ux, uy) until the pin reach reaches `target` x nominal length (closed loop), or give up. */
async function pullTo(page: Page, ux: number, uy: number, target: number, startX: number, startY: number) {
  let d = 0
  for (let i = 0; i < 160; i++) {
    d += 6; await page.mouse.move(startX + ux * d, startY + uy * d); await page.waitForTimeout(16)
    if (i % 3 === 0 && reachOf(await probe(page)) >= target * 4.2) break
  }
  await frames(page, 45)
}

test('capture', async ({ page }) => {
  test.skip(!process.env.EVIDENCE, 'opt-in evidence capture')
  const t0 = Date.now() // video starts with the page; marks below are seconds into the video
  const marks: Record<string, number> = {}
  const mark = (k: string) => { marks[k] = +((Date.now() - t0) / 1000).toFixed(2) }
  test.setTimeout(420_000)
  await page.goto('/?inspect')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
  await frames(page, 240)
  const box = (await page.locator('.stage').boundingBox())!
  const pull = async (name: string, ux: number, uy: number, ext: number, keep = false) => {
    const { center } = await probe(page)
    await page.mouse.move(center.x, center.y); await page.mouse.down()
    await pullTo(page, ux, uy, 1 + ext, center.x, center.y)
    await page.screenshot({ path: `${dir}/${name}.png` }); await note(page, name)
    if (!keep) { await page.mouse.up(); await frames(page, 300) }
  }
  await page.screenshot({ path: `${dir}/01-rest.png` }); await note(page, '01-rest')
  await pull('02-extension-15pct-horizontal', 1, 0.15, 0.15)
  await pull('03-extension-30pct-diagonal', 0.8, 0.6, 0.30)
  await pull('04-maximum-extension-horizontal', 1, 0.1, 0.60)   // ask for more than allowed: the mapping saturates below the hard limit
  await pull('05-pull-diagonal-up-left', -0.9, -0.2, 0.30)
  await pull('06-pull-vertical-down', 0, 1, 0.30)
  // release sequence from a large horizontal pull: immediately after release, recoil overshoot, settled
  const { center } = await probe(page)
  await page.mouse.move(center.x, center.y); await page.mouse.down()
  await pullTo(page, 1, 0.12, 1.30, center.x, center.y)
  await note(page, '07-before-release')
  await page.mouse.up()
  await frames(page, 3); await page.screenshot({ path: `${dir}/07-shortly-after-release.png` }); await note(page, '07-shortly-after-release')
  // find the overshoot: the frame with the minimum reach in the first 1.5 s
  let minReach = Infinity
  const f0 = (await probe(page)).frames
  for (let i = 0; i < 90; i++) {
    await frames(page, 1); const p = await probe(page), r = reachOf(p)
    if (r < minReach - 0.002) { minReach = r } else if (r > minReach + 0.12 && i > 6) break
  }
  await page.screenshot({ path: `${dir}/08-recoil-overshoot.png` }); await note(page, '08-recoil-overshoot')
  void f0
  await frames(page, 500)
  await page.screenshot({ path: `${dir}/09-settled.png` }); await note(page, '09-settled')
  // back face while stretched: flip with the keyboard, then pull
  await page.locator('.badge-target').focus(); await page.keyboard.press('Enter'); await frames(page, 360)
  const c2 = (await probe(page)).center
  await page.mouse.move(c2.x, c2.y); await page.mouse.down()
  await pullTo(page, 0.03, 1, 1.26, c2.x, c2.y) // vertical pull keeps the flipped orientation (a horizontal drag would also turn the card)
  await page.screenshot({ path: `${dir}/10-back-face-stretched.png` }); await note(page, '10-back-face-stretched'); if (Math.abs((log['10-back-face-stretched'] as { cardYawDeg: number }).cardYawDeg) < 140) throw new Error('card is not back-facing: ' + JSON.stringify(log['10-back-face-stretched']))
  const c3 = await probe(page)
  await page.screenshot({ path: `${dir}/10b-back-face-stretched-strap-closeup.png`, clip: { x: Math.max(0, c3.center.x - 200), y: box.y, width: 400, height: 300 } })
  await page.mouse.up(); await frames(page, 300)
  // a second, deliberate bounce for the video: slow stretch, hold, release
  // final, clean stretch -> hold -> release -> settle sequence for the video review (marks are seconds into the video)
  { const { center } = await probe(page); await page.mouse.move(center.x, center.y); await page.mouse.down(); mark('pull-start')
    await pullTo(page, 0.9, 0.35, 1.30, center.x, center.y); await frames(page, 30); mark('held'); await page.screenshot({ path: `${dir}/11-video-stretch.png` }); await note(page, '11-video-stretch')
    await page.mouse.up(); mark('release') }
  await frames(page, 420); mark('settled')
  writeFileSync(`${dir}/video-marks.json`, JSON.stringify(marks, null, 2))
  writeFileSync(`${dir}/shot-measurements.json`, JSON.stringify(log, null, 2))
  // A video is only finalised when its CONTEXT closes (copying right after page.close() produced a truncated file before).
  const video = page.video()
  await page.context().close()
  if (video) await video.saveAs(`${dir}/elastic-interaction.webm`)
})

test('wide camera (dev ?camz=17): the whole stretched strap in frame', async ({ page }) => {
  test.skip(!process.env.EVIDENCE, 'opt-in evidence capture')
  test.setTimeout(120_000)
  await page.goto('/?inspect&camz=17')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 200, null, { timeout: 60_000 })
  await page.screenshot({ path: `${dir}/14-wide-rest.png` })
  for (const [name, ux, uy] of [['15-wide-stretch-diagonal', 0.8, 0.6], ['16-wide-stretch-horizontal', -1, 0.1]] as const) {
    const { center } = await probe(page)
    await page.mouse.move(center.x, center.y); await page.mouse.down()
    await pullTo(page, ux, uy, 1.30, center.x, center.y)
    await page.screenshot({ path: `${dir}/${name}.png` })
    await page.mouse.up(); await frames(page, 300)
  }
  void card
})
