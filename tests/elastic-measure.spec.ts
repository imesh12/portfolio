// Measurement harness (opt-in: VARIANTS="name:query,name2:query2" OUT=<folder under evidence/task-002b>).
// Same scenarios for the baseline, compat mode and every elastic variant. Not a pass/fail test.
import { test, type Page } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'

type P = { frames: number, center: { x: number, y: number }, bodies: number[][], speed: number, ropeLength: number, torsion: { twist: number }, physicsSteps: number }
const out = `evidence/task-002b/${process.env.OUT ?? 'unset'}`
const probe = (page: Page) => page.evaluate(() => window.__badge!()) as Promise<P>
const ribbon = (page: Page) => page.evaluate(() => window.__ribbon!)
const frames = (page: Page, n: number) => page.evaluate(n0 => new Promise<void>(res => {
  const s = window.__badge!().frames
  const t = setInterval(() => { if (window.__badge!().frames - s >= n0) { clearInterval(t); res() } }, 10)
}), n)
const card = (p: P) => p.bodies[p.bodies.length - 1]
const pinPos = (p: P) => { // card position + rotation * (0, 1.89, 0)
  const [x, y, z, qx, qy, qz, qw] = card(p), v = [0, 1.89, 0]
  const t = [2 * (qy * v[2] - qz * v[1]), 2 * (qz * v[0] - qx * v[2]), 2 * (qx * v[1] - qy * v[0])]
  return [x + v[0] + qw * t[0] + (qy * t[2] - qz * t[1]), y + v[1] + qw * t[1] + (qz * t[0] - qx * t[2]), z + v[2] + qw * t[2] + (qx * t[1] - qy * t[0])]
}
const reachOf = (p: P) => { const a = p.bodies[0], q = pinPos(p); return Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) }

const variants = (process.env.VARIANTS ?? '').split(',').filter(Boolean).map(s => { const i = s.indexOf(':'); return [s.slice(0, i), s.slice(i + 1)] as const })
for (const [name, query] of variants) {
  test(`measure ${name}`, async ({ page }) => {
    test.skip(!process.env.OUT, 'measurement harness')
    test.setTimeout(240_000)
    mkdirSync(out, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.goto(`/?inspect${query ? '&' + query : ''}`)
    await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
    await frames(page, 240)
    const r: Record<string, unknown> = { variant: name, query }
    const L = (await probe(page)).ropeLength
    r.nominalRopeLength = L
    let worstTwist = 0, finiteAll = true, maxSpeed = 0
    const snap = async (tag: string) => {
      const p = await probe(page), d = await ribbon(page), q = pinPos(p)
      worstTwist = Math.max(worstTwist, d.maxLocalTwist); finiteAll &&= d.finite && p.bodies.every(b => b.every(Number.isFinite))
      maxSpeed = Math.max(maxSpeed, p.speed)
      r[tag] = { pinReach: +reachOf(p).toFixed(4), extensionRatio: +(reachOf(p) / L - 1).toFixed(4), renderedRibbonLength: +d.length.toFixed(4),
        cardPos: card(p).slice(0, 3).map(v => +v.toFixed(3)), pin: q.map(v => +v.toFixed(3)), speed: +p.speed.toFixed(4), localTwist: +d.maxLocalTwist.toFixed(4),
        torsionTwist: +p.torsion.twist.toFixed(3), endResidual: +d.endResidual.toFixed(4), widthMin: +d.widthMin.toFixed(4), widthMax: +d.widthMax.toFixed(4) }
      return p
    }
    const hold = async (tag: string, dx: number, dy: number, steps = 40) => {
      const { center } = await probe(page)
      await page.mouse.move(center.x, center.y); await page.mouse.down()
      for (let i = 1; i <= steps; i++) { await page.mouse.move(center.x + dx * i / steps, center.y + dy * i / steps); await page.waitForTimeout(16) }
      await frames(page, 45)
      await snap(tag); await page.screenshot({ path: `${out}/${name}-${tag}.png` })
    }
    await snap('rest'); await page.screenshot({ path: `${out}/${name}-rest.png` })
    await page.screenshot({ path: `${out}/${name}-rest-closeup.png`, clip: { x: 540, y: 255, width: 360, height: 300 } })
    // pulls (held), each followed by a release and 30 s... of observation for the horizontal one
    await hold('pullVertical', 0, 700); await page.mouse.up(); await frames(page, 360)
    await hold('pullDiagonal', 900, 450); await page.mouse.up(); await frames(page, 360)
    await hold('pullHorizontalMax', 1500, 0)
    // release and record the recoil time series
    const rest = (r.rest as { pinReach: number }).pinReach // measured equilibrium reach under gravity (NOT the nominal length)
    await page.mouse.up()
    const series: { f: number, reach: number, speed: number }[] = []
    const f0 = (await probe(page)).frames
    let imm = false
    for (let k = 0; k < 700; k++) {
      await frames(page, 1)
      const p = await probe(page), reach = reachOf(p)
      series.push({ f: p.frames - f0, reach: +reach.toFixed(4), speed: +p.speed.toFixed(4) }); maxSpeed = Math.max(maxSpeed, p.speed)
      if (!imm && k === 2) { imm = true; await snap('afterRelease'); await page.screenshot({ path: `${out}/${name}-afterRelease.png` }) }
    }
    // metrics from the series: overshoot below the rest reach, oscillation count (zero crossings with hysteresis), settle time
    let minReach = Infinity, cross = 0, last = 0
    for (const s of series) {
      minReach = Math.min(minReach, s.reach)
      const e = s.reach - rest, sign = e > 0.03 ? 1 : e < -0.03 ? -1 : 0
      if (sign && last && sign !== last) cross++
      if (sign) last = sign
    }
    let settle = -1, calm = 0
    for (const s of series) { calm = Math.abs(s.reach - rest) < 0.05 && s.speed < 0.08 ? calm + 1 : 0; if (calm >= 30) { settle = s.f - 29; break } }
    const peak = series.reduce((m, s) => Math.max(m, s.speed), 0)
    r.release = { peakSpeed: +peak.toFixed(3), minReachAfterRelease: +minReach.toFixed(3), overshootBelowRest: +Math.max(0, rest - minReach).toFixed(3), reachCrossingsOfRest: cross, settleFrames: settle, settleSeconds: settle < 0 ? null : +(settle / 60).toFixed(2) }
    r.timeSeriesEveryFrame = series.filter((_, i) => i % 5 === 0)
    await snap('settled'); await page.screenshot({ path: `${out}/${name}-settled.png` })
    r.worstLocalTwist = +worstTwist.toFixed(4); r.allFinite = finiteAll; r.maxCardSpeedObserved = +maxSpeed.toFixed(3)
    r.physicsMs = await page.evaluate(() => window.__physicsMs)
    r.ribbonUpdateMs = (await ribbon(page)).updateMs
    r.elastic = await page.evaluate(() => (window as unknown as { __elastic?: () => unknown }).__elastic?.() ?? null)
    writeFileSync(`${out}/${name}.json`, JSON.stringify(r, null, 2)); console.log(name, JSON.stringify({ rest: r.rest, pullH: r.pullHorizontalMax, release: r.release }))
  })
}
