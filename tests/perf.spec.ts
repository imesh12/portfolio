// Performance measurement harness (opt-in: PERF=1). Writes evidence/task-002b/performance/performance.json (or $PERF_OUT).
import { test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const stats = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: a.length, meanMs: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p50Ms: +q(.5).toFixed(2), p95Ms: +q(.95).toFixed(2), p99Ms: +q(.99).toFixed(2), maxMs: +s[s.length - 1].toFixed(2) } }
const sampleFrames = (page: Page, ms: number) => page.evaluate(d => new Promise<number[]>(res => {
  const out: number[] = []; let last = performance.now(); const end = last + d
  const tick = (t: number) => { out.push(t - last); last = t; if (t < end) requestAnimationFrame(tick); else res(out) }
  requestAnimationFrame(tick)
}), ms)
const heap = (page: Page) => page.evaluate(() => { (window as unknown as { gc?: () => void }).gc?.(); return (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize })

const amp = Number(process.env.PERF_AMP ?? 1) // 1 = the TASK 002B baseline motion; larger = keeps the strap stretched
test('performance measurements', async ({ page }) => {
  test.skip(!process.env.PERF, 'opt-in measurement')
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/?inspect')
  await page.waitForFunction(() => window.__badge && window.__badge().frames > 90, null, { timeout: 60_000 })
  const r: Record<string, unknown> = {}
  r.renderer = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2')!; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown' })
  r.browser = await page.evaluate(() => navigator.userAgent)
  r.viewport = '1440x960 CSS px, DPR 1'
  r.restFrameTimes = stats(await sampleFrames(page, 5000))
  const h0 = await heap(page)
  // sustained interaction: ~20 s of continuous dragging in sweeps
  const { center } = await page.evaluate(() => window.__badge!())
  await page.mouse.move(center.x, center.y); await page.mouse.down()
  const frameTimes: number[] = []
  for (let round = 0; round < 10; round++) {
    const sampling = sampleFrames(page, 2000)
    for (let i = 0; i < 100; i++) { const a = (round * 100 + i) * 0.09; await page.mouse.move(center.x + 380 * amp * Math.sin(a), center.y + 90 * amp * Math.cos(a * 1.3)); await page.waitForTimeout(16) }
    frameTimes.push(...await sampling)
  }
  await page.mouse.up()
  r.draggingFrameTimes = stats(frameTimes)
  const h1 = await heap(page)
  r.heapBeforeBytes = h0; r.heapAfterSustainedBytes = h1; r.heapGrowthBytes = h1 - h0
  r.heapGrowthNote = 'JS heap after forced GC, before vs after ~20 s of continuous dragging (Chrome performance.memory; coarse, quantised)'
  r.rendererInfo = await page.evaluate(() => window.__perf)
  r.ribbon = await page.evaluate(() => { const d = window.__ribbon!; return { vertices: d.vertices, samples: d.samplesN, lastUpdateMs: d.updateMs } })
  r.physicsStepMs = await page.evaluate(() => window.__physicsMs)
  r.elasticSolver = await page.evaluate(() => { const e = window.__elastic?.(); return e ? { stepMsMean: e.stepMsMean, maxTension: e.maxTension, maxPinReach: e.maxPinReach, finite: e.finite } : null })
  r.motionAmplitude = amp
  r.note = 'frame times are requestAnimationFrame deltas in headless Edge (compositor-paced, 60 Hz cap); they show whether 60 fps is sustained, not available headroom'
  writeFileSync(process.env.PERF_OUT ?? 'evidence/task-002b/performance/performance.json', JSON.stringify(r, null, 2))
  console.log(JSON.stringify(r, null, 1))
})
