import { expect, type Page } from '@playwright/test'

export type Probe = NonNullable<ReturnType<NonNullable<Window['__badge']>>>
export const probe = (page: Page) => page.evaluate(() => window.__badge!()) as Promise<Probe>
export const ribbon = (page: Page) => page.evaluate(() => window.__ribbon!)
export const elastic = (page: Page) => page.evaluate(() => window.__elastic!())
export const frames = (page: Page, n: number) => page.evaluate(n0 => new Promise<void>(res => {
  const s = window.__badge!().frames
  const t = setInterval(() => { if (window.__badge!().frames - s >= n0) { clearInterval(t); res() } }, 10)
}), n)
export const waitReady = (page: Page) => page.waitForFunction(() => window.__badge && window.__badge().frames > 5, null, { timeout: 60_000 })
export const card = (p: Probe) => p.bodies[p.bodies.length - 1]
export const pin = (p: Probe) => {
  const [x, y, z, qx, qy, qz, qw] = card(p), v = [0, 1.89, 0]
  const t = [2 * (qy * v[2] - qz * v[1]), 2 * (qz * v[0] - qx * v[2]), 2 * (qx * v[1] - qy * v[0])]
  return [x + v[0] + qw * t[0] + (qy * t[2] - qz * t[1]), y + v[1] + qw * t[1] + (qz * t[0] - qx * t[2]), z + v[2] + qw * t[2] + (qx * t[1] - qy * t[0])]
}
export const reachOf = (p: Probe) => { const a = p.bodies[0], q = pin(p); return Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) }
export const finite = (p: Probe) => p.bodies.every(b => b.every(Number.isFinite) && Math.abs(b[0]) < 30 && Math.abs(b[1]) < 30)
export const yaw = (p: Probe) => { const [, , , x, y, z, w] = card(p); return Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + x * x)) }

export async function drag(page: Page, dx: number, dy: number, steps = 16, release = true) {
  const { center } = await probe(page)
  await page.mouse.move(center.x, center.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) { await page.mouse.move(center.x + dx * i / steps, center.y + dy * i / steps); await page.waitForTimeout(16) }
  if (release) await page.mouse.up()
  return center
}
export const sweeps = async (page: Page) => { for (const dx of [700, -300, 650]) { await drag(page, dx, 0, 30); await frames(page, 30) } }

/** Collects console / page errors; call `expectNoErrors` in afterEach. */
export function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()) })
  return { errors, expectNone: () => expect(errors, 'browser console errors').toEqual([]) }
}
