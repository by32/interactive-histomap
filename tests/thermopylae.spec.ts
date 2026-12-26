import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { filmFingerprint } from '../src/thermopylae/fingerprint'

/** What goes wrong on the page as it runs. A shader that does not compile throws nothing: three.js says so in the console, and draws nothing. */
function faults(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('THREE.')) errors.push(m.text())
  })
  return errors
}

// the walkthrough is a second page of the site: a three.js scene with a
// scripted tour and a seekable film of the whole battle
test('the Thermopylae page opens on the film and returns to the walkthrough', async ({ page }) => {
  // the film opens on the Persian camp, one of its heaviest scenes, at two seconds a frame in software WebGL: give it room
  test.setTimeout(240_000)
  const errors = faults(page)
  await page.goto('thermopylae.html')
  await expect(page).toHaveTitle(/Thermopylae/)
  await expect(page.locator('body.ready')).toBeAttached({ timeout: 30_000 })

  const canvas = page.locator('#scene')
  await expect(canvas).toBeVisible()
  const box = (await canvas.boundingBox())!
  expect(box.width).toBeGreaterThan(300)
  expect(box.height).toBeGreaterThan(300)

  // with no hash the film starts
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'film')
  await expect(page.locator('#cinema')).toBeVisible()
  // and, once its men and tents are there, moves
  await expect.poll(async () => Number(await page.locator('#film-scrub').inputValue()), { timeout: 60_000 }).toBeGreaterThan(0)
  // chapters step forward and back from the transport
  await page.getByRole('button', { name: 'Next chapter' }).click()
  await expect(page.locator('#film-number')).toHaveText('02 / 17')
  await page.getByRole('button', { name: 'Previous chapter' }).click()
  await expect(page.locator('#film-number')).toHaveText('01 / 17')
  await page.getByRole('button', { name: 'Back to walkthrough' }).click()
  await expect(page.locator('body')).not.toHaveAttribute('data-mode', 'film')
  await expect(page.locator('#panel')).toBeVisible()
  expect(errors).toEqual([])
})

test('the film waits for the camps, but not for ever', async ({ page }) => {
  test.setTimeout(150_000)
  // the camp models never come, and the longest wait ends when the test says so
  await page.route(/gear\.glb/, () => {})
  await page.addInitScript(() => {
    const later = window.setTimeout
    window.setTimeout = ((run: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms !== 8000) return later(run, ms, ...rest)
      Object.assign(window, { giveUp: run })
      return 0
    }) as typeof window.setTimeout
  })
  await page.goto('thermopylae.html')
  const body = page.locator('body'), clock = page.locator('#film-time'), at = async () => Number(await page.locator('#film-scrub').inputValue())
  const frames = () => page.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)) })
  // the men alone do not start it
  await expect(body).toHaveAttribute('data-soldiers', 'blender', { timeout: 60_000 })
  await frames()
  expect(await at()).toBe(0)
  await expect(clock).toHaveText('Loading…')
  // paused while it waits, it does not look stuck
  await page.evaluate(() => document.dispatchEvent(new Event('evidence-open')))
  await expect(clock).toHaveText('0:00 / 3:46')
  await page.locator('#film-play').click()
  await expect(clock).toHaveText('Loading…')
  await page.evaluate(() => (window as unknown as { giveUp: () => void }).giveUp())
  await expect.poll(at, { timeout: 30_000 }).toBeGreaterThan(0)
  await expect(body).toHaveAttribute('data-scenery', 'loading')
})

test('the way back opens the map in the year of the battle', async ({ page, request }) => {
  const back = /class="back" href="([^"]+)"/.exec(await (await request.get('thermopylae.html')).text())![1]
  await page.goto(back)
  await expect(page.locator('.year-label')).toHaveText('480 BC')
  await expect(page.locator('.info-panel h2')).toHaveText(/Achaemenid/)
})

test('the walkthrough steps through its scenes', async ({ page }) => {
  // many steps and both topographies against software WebGL: give it room
  test.setTimeout(360_000)
  const errors = faults(page)
  await page.goto('thermopylae.html#s=1')
  await expect(page.locator('body.ready')).toBeAttached({ timeout: 30_000 })
  await expect(page.locator('#stage-title')).toHaveText('The Hot Gates')
  await expect(page.locator('#counter')).toHaveText('01 / 11')
  await expect(page.getByRole('button', { name: 'Previous step' })).toBeDisabled()

  // next button and arrow keys advance the tour; the hash follows
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(page.locator('#stage-title')).toHaveText('Xerxes waits at Trachis')
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('s=2')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#counter')).toHaveText('03 / 11')

  // place names are drawn as DOM labels over the canvas
  await expect
    .poll(async () => page.locator('#labels .label:visible').count(), { timeout: 20_000 })
    .toBeGreaterThan(2)
  // and none is written over another or over the buttons
  const collisions = () => page.evaluate(() => {
    const boxes = [...document.querySelectorAll<HTMLElement>('#labels .label, .topbar .tools')].filter((el) => el.offsetWidth).map((el) => [el.textContent!, el.getBoundingClientRect()] as const)
    return boxes.flatMap(([a, p], i) => boxes.slice(i + 1).filter(([, q]) => p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top).map(([b]) => `${a} / ${b}`))
  })
  expect(await collisions()).toEqual([])

  // everything beyond the story and the step controls waits in the Options menu
  const options = page.getByRole('button', { name: 'Options' })
  await expect(page.locator('#menu')).toBeHidden()
  await options.click()
  await expect(page.locator('#menu')).toBeVisible()

  // the armies legend lists both sides; opening it closes the menu
  await page.getByRole('button', { name: 'Armies' }).click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#legend-list li')).toHaveCount(8)
  await expect(page.locator('#legend')).toContainText('Spartans')
  await expect(page.locator('#legend')).toContainText('Immortals')
  await page.locator('#legend-close').click()
  await expect(page.locator('#legend')).toBeHidden()

  // the topography switch swaps in today's silted plain and is remembered in the hash
  await expect(page.locator('body')).toHaveAttribute('data-topo', '480bc')
  await options.click()
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-topo', 'today')
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('t=today')
  await page.keyboard.press('t')
  await expect(page.locator('body')).toHaveAttribute('data-topo', '480bc')

  // a deep link lands on its scene
  await page.goto('thermopylae.html#s=10')
  await expect(page.locator('#stage-title')).toHaveText('The last stand on Kolonos hill')

  expect(errors).toEqual([])
})

test('the Blender assets load: soldiers, baked terrain, scenery, stills and the rendered film', async ({ page }) => {
  // loads the GLB and both terrain textures into software WebGL: give it room
  test.setTimeout(360_000)
  const errors = faults(page)
  await page.goto('thermopylae.html#s=3')
  await expect(page.locator('body')).toHaveAttribute('data-soldiers', 'blender', { timeout: 30_000 })
  await expect(page.locator('body')).toHaveAttribute('data-terrain', 'baked', { timeout: 60_000 })
  await expect(page.locator('body')).toHaveAttribute('data-scenery', 'ready', { timeout: 120_000 })
  // a still exists for this step: it is either waiting for the view to settle or shown
  await expect(page.locator('body')).toHaveAttribute('data-still', /waiting|shown|none/, { timeout: 30_000 })
  // the cinematic switch in the Options menu turns stills off and back on
  await page.getByRole('button', { name: 'Options' }).click()
  const chip = page.getByRole('button', { name: 'Cinematic stills' })
  await chip.click()
  await expect(page.locator('body')).toHaveAttribute('data-still', 'off')
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('c=0')
  await chip.click()
  await expect(page.locator('body')).not.toHaveAttribute('data-still', 'off')
  // the Cycles film is offered only once one has been published with the site
  // (a dev or preview server may answer a missing file with the page itself, so parse it)
  const hasFilm = await page.evaluate(async () => {
    const r = await fetch('thermopylae/film/film.json')
    return r.ok && (await r.text().then((t) => { try { return Boolean(JSON.parse(t).sources) } catch { return false } }))
  })
  await expect(page.locator('#rendered-film-open')).toBeHidden()
  // ...and only while it shows the battle as it is now
  if (hasFilm) await expect(page.locator('body')).toHaveAttribute('data-rendered-film', /^(available|stale)$/)
  expect(errors).toEqual([])
})

// The people who most need the video are those whose machine is too busy drawing the 3D view.
test('the rendered film is offered on a machine that is never idle, and the 3D view rests while it is open', async ({ page }) => {
  // the film's opening is slow to draw in software WebGL: give it room
  test.setTimeout(150_000)
  await page.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype.drawElements
    const count = Object.assign(window, { drawn: 0 })
    WebGL2RenderingContext.prototype.drawElements = function (...args) { count.drawn++; draw.apply(this, args) }
    window.requestIdleCallback = (run, options) =>
      options?.timeout ? window.setTimeout(() => run({ didTimeout: true, timeRemaining: () => 0 }), options.timeout) : 0
  })
  await page.route('**/thermopylae/film/film.json', (route) => route.fulfill({
    json: { fingerprint: filmFingerprint(), start: 0, duration: 226, sources: [{ src: 'film.webm', type: 'video/webm' }], poster: 'poster.jpg', chapters: 'chapters.vtt' },
  }))
  await page.goto('thermopylae.html')
  await expect(page.locator('body')).toHaveAttribute('data-rendered-film', 'available', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Cycles render' }).click()
  await expect(page.locator('#rendered-film')).toBeVisible()
  // drawing behind the video would slow the very machines that need it
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn)
  const before = await drawn()
  await page.waitForTimeout(5000)
  expect(await drawn()).toBe(before)
  await page.getByRole('button', { name: 'Close the rendered film' }).click()
  await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(before)
})

test('the histomap links to the walkthrough', async ({ page }) => {
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  const link = page.getByRole('link', { name: /Thermopylae 3D/ })
  await expect(link).toHaveAttribute('href', /thermopylae\.html$/)
})

// GitHub Pages lets a browser keep a file for a while. Last week's soldiers do not fit this week's
// rig, and a page given them would fall back on the plain primitive figures.
test('models and textures are asked for by their contents, so an old copy never meets a new page', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (/thermopylae\/(models|scenery)\//.test(r.url())) asked.push(r.url()) })
  await page.goto('thermopylae.html#s=1')
  await expect(page.locator('body[data-soldiers="blender"][data-scenery="ready"]')).toBeAttached({ timeout: 60_000 })
  expect(asked.some((u) => u.includes('soldiers.glb'))).toBe(true)
  for (const url of asked) {
    const { pathname, searchParams } = new URL(url)
    const file = readFileSync(`public/${pathname.slice(pathname.indexOf('thermopylae/'))}`)
    expect(searchParams.get('v'), url).toBe(createHash('sha256').update(file).digest('hex').slice(0, 10))
  }
})
