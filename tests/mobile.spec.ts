import { test, expect, devices } from '@playwright/test'

const dir = process.env.EVIDENCE_DIR ?? 'evidence/task-002b/final'
test.use({ ...devices['Pixel 7'], channel: 'msedge' })
test('11 mobile touch drag', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/?inspect')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
  await page.screenshot({ path: `${dir}/11-mobile-rest.png` })
  const p0 = await page.evaluate(() => window.__badge!())
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', p0.center.x, p0.center.y)
  for (let i = 1; i <= 10; i++) { await touch('touchMove', p0.center.x - 8 * i, p0.center.y + 4 * i); await page.waitForTimeout(30) }
  expect((await page.evaluate(() => window.__badge!())).dragging).toBe(true)
  await page.screenshot({ path: `${dir}/12-mobile-dragging.png` })
  await touch('touchEnd', 0, 0)
  await page.waitForTimeout(500)
  const end = await page.evaluate(() => window.__badge!())
  expect(end.dragging).toBe(false); expect(end.dynamic).toBe(true)
  await page.waitForTimeout(4000)
  const r = await page.evaluate(() => window.__ribbon!)
  expect(Math.abs(r.twist)).toBeLessThan(Math.PI + 0.15)
  expect(errors).toEqual([])
})

test('11b mobile touch stretches the elastic strap, then it recoils and settles', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('/?inspect')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
  const reach = (p: Awaited<ReturnType<NonNullable<Window['__badge']>>>) => {
    const b = p.bodies[p.bodies.length - 1], a = p.bodies[0], [x, y, z, qx, qy, qz, qw] = b, v = [0, 1.89, 0]
    const t = [2 * (qy * v[2] - qz * v[1]), 2 * (qz * v[0] - qx * v[2]), 2 * (qx * v[1] - qy * v[0])]
    const q = [x + v[0] + qw * t[0] + (qy * t[2] - qz * t[1]), y + v[1] + qw * t[1] + (qz * t[0] - qx * t[2]), z + v[2] + qw * t[2] + (qx * t[1] - qy * t[0])]
    return Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2])
  }
  const p0 = await page.evaluate(() => window.__badge!())
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', p0.center.x, p0.center.y)
  for (let i = 1; i <= 24; i++) { await touch('touchMove', p0.center.x + 5 * i, p0.center.y + 14 * i); await page.waitForTimeout(24) }
  await page.waitForTimeout(500)
  const held = await page.evaluate(() => window.__badge!())
  expect(held.dragging).toBe(true)
  expect(reach(held)).toBeGreaterThan(held.restReach + 0.3)       // stretched by touch
  expect(reach(held)).toBeLessThan(held.hardReach)
  await page.screenshot({ path: `${dir}/13-mobile-stretched.png` })
  await touch('touchEnd', 0, 0)
  await page.waitForTimeout(9000)
  const end = await page.evaluate(() => window.__badge!())
  expect(end.dragging).toBe(false); expect(end.dynamic).toBe(true)
  expect(Math.abs(reach(end) - end.restReach)).toBeLessThan(0.08) // recoiled and settled
  expect(errors).toEqual([])
})
