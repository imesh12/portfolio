// Evidence/measurement harness (not a pass/fail regression test). OUT selects baseline|after.
import { test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'

// Opt-in only (OUT=<dir>), so a normal test run can never overwrite the stored baseline evidence.
const out = `evidence/task-002b/${process.env.OUT ?? 'unset'}`
type P = { frames: number, dragging: boolean, dynamic: boolean, center: { x: number, y: number }, bodies: number[][], speed: number }
const probe = (page: Page) => page.evaluate(() => window.__badge!()) as Promise<P>
const twist = (page: Page) => page.evaluate(() => window.__ribbonTwist ?? null)
const frames = (page: Page, n: number) => page.evaluate(n0 => new Promise<void>(res => {
  const s = window.__badge!().frames
  const t = setInterval(() => { if (window.__badge!().frames - s >= n0) { clearInterval(t); res() } }, 20)
}), n)
const yaw = (p: P) => { const [, , , x, y, z, w] = p.bodies[p.bodies.length - 1]; return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)) }

test('capture scenarios', async ({ page }) => {
  test.skip(!process.env.OUT, 'measurement harness: set OUT=<folder under evidence/task-002b>')
  test.setTimeout(300_000)
  const log: Record<string, unknown> = { renderer: await page.evaluate(() => 'n/a') }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/?inspect')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 5, null, { timeout: 60_000 })
  log.renderer = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2')!; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown' })
  log.ua = await page.evaluate(() => navigator.userAgent)
  const f0 = (await probe(page)).frames, t0 = Date.now(); await page.waitForTimeout(3000)
  log.fps = ((await probe(page)).frames - f0) / ((Date.now() - t0) / 1000)
  await frames(page, 180)
  const snap = async (name: string) => {
    const p = await probe(page)
    log[name] = { twist: await twist(page), yaw: yaw(p), card: p.bodies[p.bodies.length - 1].slice(0, 3), speed: p.speed }
    await page.screenshot({ path: `${out}/${name}.png` })
  }
  await snap('01-rest')
  await page.screenshot({ path: `${out}/01-rest-closeup-top.png`, clip: { x: 540, y: 255, width: 360, height: 300 } })
  const drag = async (dx: number, dy: number, steps: number, hold: boolean) => {
    const { center } = await probe(page)
    await page.mouse.move(center.x, center.y); await page.mouse.down()
    for (let i = 1; i <= steps; i++) { await page.mouse.move(center.x + dx * i / steps, center.y + dy * i / steps); await page.waitForTimeout(16) }
    if (!hold) await page.mouse.up()
  }
  // slow horizontal drag, held
  await drag(300, 0, 40, true); await frames(page, 10); await snap('02-drag-horizontal-held'); await page.mouse.up()
  await frames(page, 240); await snap('03-after-horizontal-release-settled')
  // diagonal large drag, held
  await drag(520, -240, 40, true); await frames(page, 10); await snap('04-drag-diagonal-large-held'); await page.mouse.up()
  await frames(page, 240); await snap('05-after-diagonal-release-settled')
  // rotation-heavy drag (the reproduction of the user's defect): wide horizontal sweeps
  for (const dx of [700, -300, 650]) { await drag(dx, 0, 30, false); await frames(page, 30) }
  await frames(page, 300); await snap('06-after-multi-sweep-settled')
  await page.screenshot({ path: `${out}/06-after-multi-sweep-closeup-top.png`, clip: { x: 540, y: 255, width: 360, height: 300 } })
  await frames(page, 600); await snap('07-after-multi-sweep-much-later')
  writeFileSync(`${out}/measurements.json`, JSON.stringify(log, null, 2))
  console.log(JSON.stringify(log, null, 1))
})
