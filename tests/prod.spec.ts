// Production-build smoke test (npx playwright test -c playwright.prod.config.ts). No dev probes exist in the built bundle, so
// behaviour is observed through the DOM: the badge button's clip-path is the projected card outline.
import { test, expect, type Page } from '@playwright/test'

const card = async (page: Page) => page.evaluate(() => {
  const b = document.querySelector('.badge-target') as HTMLElement
  const pts = (b.style.clipPath.match(/-?\d+(\.\d+)?px/g) ?? []).map(v => parseFloat(v))
  const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1)
  return { x: xs.reduce((a, c) => a + c, 0) / xs.length, y: ys.reduce((a, c) => a + c, 0) / ys.length, w: Math.max(...xs) - Math.min(...xs) }
})
const settle = (page: Page, ms: number) => page.waitForTimeout(ms)
async function pullFar(page: Page, dx: number, dy: number) {
  const c = await card(page), box = (await page.locator('.badge-target').boundingBox())!
  const x0 = box.x + c.x, y0 = box.y + c.y
  await page.mouse.move(x0, y0); await page.mouse.down()
  for (let i = 1; i <= 40; i++) { await page.mouse.move(x0 + dx * i / 40, y0 + dy * i / 40); await page.waitForTimeout(16) }
  await settle(page, 900)
}

let errors: string[]
test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.setViewportSize({ width: 1440, height: 960 })
})
test.afterEach(() => expect(errors).toEqual([]))

test('P1 production build renders, exposes no dev probes and no diagnostics UI', async ({ page }) => {
  await page.goto('/?inspect&elastic=0')
  await expect(page.locator('.viewport canvas')).toBeVisible({ timeout: 30_000 })
  await settle(page, 3000)
  const leaked = await page.evaluate(() => ['__badge', '__elastic', '__elasticReset', '__ribbon', '__ribbonSnapshot', '__ribbonTwist', '__physicsMs', '__perf'].filter(k => k in window))
  expect(leaked).toEqual([])
  // production never draws the physics-debug frame overlay even if the switch is toggled (the toggle itself is a dev affordance)
  const c = await card(page); expect(c.w).toBeGreaterThan(150)
})

test('P2 dev-only URL parameters are ignored in production', async ({ page }) => {
  test.setTimeout(120_000)
  const run = async (url: string) => { await page.goto(url); await expect(page.locator('.viewport canvas')).toBeVisible({ timeout: 30_000 }); await settle(page, 4000); const rest = await card(page); await pullFar(page, 1500, 0); const held = await card(page); await page.mouse.up(); return { rest, held } }
  const a = await run('/')
  const b = await run('/?elastic=0&preset=soft&emax=0.8&ek=5&ec=0&ep=8&enarrow=0.3&etex=0&camz=20&bodies=3&rope=2&tk=0&inspect')
  expect(Math.abs(a.rest.x - b.rest.x)).toBeLessThan(8); expect(Math.abs(a.rest.y - b.rest.y)).toBeLessThan(8); expect(Math.abs(a.rest.w - b.rest.w)).toBeLessThan(8) // camz / bodies / rope ignored
  expect(Math.abs(a.held.x - b.held.x)).toBeLessThan(40); expect(Math.abs(a.held.y - b.held.y)).toBeLessThan(40)                                         // elastic=0 / preset ignored
})

test('P3 production default is the elastic strap: a far pull goes beyond the old rigid reach, then it recoils', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/'); await expect(page.locator('.viewport canvas')).toBeVisible({ timeout: 30_000 }); await settle(page, 4000)
  const rest = await card(page)
  await pullFar(page, 1500, 0)
  const held = await card(page)
  // TASK 002B baseline (rigid): the card centre reached x = 3.06 world units = ~386 px at this viewport; elastic reaches ~4.0 = ~504 px.
  expect(held.x - rest.x).toBeGreaterThan(440)
  await page.mouse.up(); await settle(page, 9000)
  const back = await card(page)
  expect(Math.abs(back.x - rest.x)).toBeLessThan(8); expect(Math.abs(back.y - rest.y)).toBeLessThan(8) // recoiled and settled
})

test('P4 reset works in the production build', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('.viewport canvas')).toBeVisible({ timeout: 30_000 }); await settle(page, 4000)
  const rest = await card(page)
  await pullFar(page, -900, 200); await page.mouse.up(); await settle(page, 300)
  await page.getByRole('button', { name: 'Reset badge' }).click(); await settle(page, 5000)
  const c = await card(page)
  expect(Math.abs(c.x - rest.x)).toBeLessThan(8); expect(Math.abs(c.y - rest.y)).toBeLessThan(8)
})
