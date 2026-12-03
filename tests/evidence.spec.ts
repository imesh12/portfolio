// Evidence capture (opt-in: EVIDENCE=1). Screenshots + a recorded interaction video under $EVIDENCE_DIR.
import { test, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'

// LEGACY TASK 002 script: its own folder by default so it can never write into the TASK 002B evidence set.
const dir = process.env.EVIDENCE_DIR ?? 'evidence/task-002b/legacy-task-002-script'
mkdirSync(dir, { recursive: true })
type P = { frames: number, center: { x: number, y: number }, bodies: number[][], speed: number, torsion: { twist: number, rest: number } }
const probe = (page: Page) => page.evaluate(() => window.__badge!()) as Promise<P>
const frames = (page: Page, n: number) => page.evaluate(n0 => new Promise<void>(res => {
  const s = window.__badge!().frames
  const t = setInterval(() => { if (window.__badge!().frames - s >= n0) { clearInterval(t); res() } }, 20)
}), n)
const yawOf = (p: P) => { const [, , , x, y, z, w] = p.bodies[p.bodies.length - 1]; return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)) }
const log: Record<string, unknown> = {}
const note = async (page: Page, name: string) => {
  const p = await probe(page), r = await page.evaluate(() => window.__ribbon!)
  log[name] = { cardYawDeg: +(yawOf(p) * 180 / Math.PI).toFixed(1), torsionTwistRad: +p.torsion.twist.toFixed(3), ribbonTwistRad: +r.twist.toFixed(3), ribbonMaxLocalTwistRad: +r.maxLocalTwist.toFixed(3), speed: +p.speed.toFixed(3) }
}
async function drag(page: Page, dx: number, dy: number, steps: number, hold: boolean, pause = 16) {
  const { center } = await probe(page)
  await page.mouse.move(center.x, center.y); await page.mouse.down()
  for (let i = 1; i <= steps; i++) { await page.mouse.move(center.x + dx * i / steps, center.y + dy * i / steps); await page.waitForTimeout(pause) }
  if (!hold) await page.mouse.up()
}
const fresh = async (page: Page) => { await page.getByRole('button', { name: 'Reset badge' }).click(); await page.waitForFunction(() => window.__badge && window.__badge().frames > 3); await frames(page, 150) }
const stageClip = async (page: Page) => {
  const box = (await page.locator('.stage').boundingBox())!, { center } = await probe(page)
  return { box, center }
}

test.use({ video: { mode: 'on', size: { width: 1280, height: 853 } }, viewport: { width: 1280, height: 853 } })

test.describe('interaction evidence + video', () => {
  test.use({ deviceScaleFactor: 1 })
  test('capture', async ({ page }) => {
    test.skip(!process.env.EVIDENCE, 'opt-in evidence capture')
    test.setTimeout(300_000)
    await page.goto('/?inspect')
    await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
    const rad = 4.0 / (await page.locator('.stage').boundingBox())!.height // rad per px of horizontal drag (see interaction.ts YAW_PER_HEIGHT)
    await frames(page, 150)
    await page.screenshot({ path: `${dir}/01-rest-front.png` }); await note(page, '01-rest-front')
    // slow diagonal drag (the video shows the motion)
    await drag(page, 300, 80, 60, true, 24); await frames(page, 20)
    await page.screenshot({ path: `${dir}/04-diagonal-drag-held.png` }); await note(page, '04-diagonal-drag-held')
    await page.mouse.up(); await frames(page, 300)
    await page.screenshot({ path: `${dir}/10-after-release-settled.png` }); await note(page, '10-after-release-settled')
    // large horizontal drag, then large diagonal drag
    await drag(page, 900, 0, 40, true, 20); await frames(page, 15)
    await page.screenshot({ path: `${dir}/05-large-horizontal-drag.png` }); await note(page, '05-large-horizontal-drag')
    await page.mouse.up(); await frames(page, 200)
    await drag(page, -800, -240, 40, true, 20); await frames(page, 15)
    await page.screenshot({ path: `${dir}/06-large-diagonal-drag.png` }); await note(page, '06-large-diagonal-drag')
    await page.mouse.up(); await frames(page, 300)
    // rotation ~90 deg, starting from the reset front-facing pose
    await fresh(page)
    await drag(page, Math.round((Math.PI / 2) / rad), 0, 30, true, 20); await frames(page, 25)
    await page.screenshot({ path: `${dir}/07-rotated-90deg-held.png` }); await note(page, '07-rotated-90deg-held')
    let c = await stageClip(page)
    await page.screenshot({ path: `${dir}/07b-rotated-90deg-strap-closeup.png`, clip: { x: c.center.x - 170, y: c.box.y, width: 340, height: 260 } })
    await page.mouse.up(); await frames(page, 240)
    // fast drag and release
    await fresh(page)
    await drag(page, 520, -120, 6, false, 8); await frames(page, 40)
    await page.screenshot({ path: `${dir}/09-fast-release-swinging.png` }); await note(page, '09-fast-release-swinging')
    await frames(page, 400)
    // back face via keyboard flip: one controlled half twist
    await fresh(page)
    await page.locator('.badge-target').focus(); await page.keyboard.press('Enter'); await frames(page, 220)
    await page.screenshot({ path: `${dir}/08-back-face.png` }); await note(page, '08-back-face')
    c = await stageClip(page)
    await page.screenshot({ path: `${dir}/08b-back-face-strap-closeup.png`, clip: { x: c.center.x - 170, y: c.box.y, width: 340, height: 260 } })
    await page.keyboard.press('Enter'); await frames(page, 220)
    // controlled twist: hold the card ~100 deg short of the back, strap visibly twisted but not pinched
    await fresh(page)
    await drag(page, Math.round((Math.PI * 0.8) / rad), 0, 40, true, 20); await frames(page, 30)
    await page.screenshot({ path: `${dir}/09b-controlled-twist-held.png` }); await note(page, '09b-controlled-twist-held')
    c = await stageClip(page)
    await page.screenshot({ path: `${dir}/09c-controlled-twist-strap-closeup.png`, clip: { x: c.center.x - 170, y: c.box.y, width: 340, height: 260 } })
    await page.mouse.up(); await frames(page, 300)
    // physics-debug overlay (frame axes: tangent green, width red, normal blue)
    await fresh(page)
    await page.getByRole('switch', { name: 'Toggle physics debug' }).click(); await frames(page, 10)
    c = await stageClip(page)
    await page.screenshot({ path: `${dir}/13-debug-frame-overlay.png`, clip: { x: c.center.x - 220, y: c.box.y, width: 440, height: 360 } })
    await page.getByRole('switch', { name: 'Toggle physics debug' }).click()
    writeFileSync(`${dir}/shot-measurements.json`, JSON.stringify(log, null, 2))
    const video = page.video()
    await page.close()
    if (video) copyFileSync(await video.path(), `${dir}/interaction.webm`)
  })
})

test.describe('2x close-ups', () => {
  test.use({ deviceScaleFactor: 2 })
  test('closeups', async ({ page }) => {
    test.skip(!process.env.EVIDENCE, 'opt-in evidence capture')
    test.setTimeout(120_000)
    await page.goto('/?inspect')
    await page.waitForFunction(() => window.__badge && window.__badge().frames > 150, null, { timeout: 60_000 })
    const { box, center } = await stageClip(page)
    await page.screenshot({ path: `${dir}/02-upper-lanyard-closeup.png`, clip: { x: center.x - 170, y: box.y, width: 340, height: 260 } })
    await page.screenshot({ path: `${dir}/03-connector-closeup.png`, clip: { x: center.x - 110, y: center.y - 230, width: 220, height: 160 } })
  })
})

test('wide camera views (dev override ?camz=17, evidence only)', async ({ page }) => {
  test.skip(!process.env.EVIDENCE, 'opt-in evidence capture')
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 853 })
  await page.goto('/?inspect&camz=17')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 120, null, { timeout: 60_000 })
  await page.screenshot({ path: `${dir}/14-wide-rest.png` })
  for (const [name, dx, dy] of [['15-wide-diagonal-drag', 520, 60], ['16-wide-large-horizontal-drag', -820, 0]] as const) {
    await drag(page, dx, dy, 40, true, 20); await frames(page, 20)
    await page.screenshot({ path: `${dir}/${name}.png` })
    await page.mouse.up(); await frames(page, 300)
  }
})
