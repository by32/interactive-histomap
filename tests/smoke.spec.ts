import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { valueIn } from '../src/lib/search'
import type { ByYear } from '../src/types'

test('the histomap loads, renders, and responds', async ({ page }) => {
  await page.goto('')
  await expect(page).toHaveTitle(/Interactive Histomap/)

  // map canvas comes up with real dimensions
  const canvas = page.locator('.maplibregl-canvas')
  await expect(canvas).toBeVisible({ timeout: 20_000 })
  const box = await canvas.boundingBox()
  expect(box!.width).toBeGreaterThan(300)
  expect(box!.height).toBeGreaterThan(300)

  // the ribbon draws a healthy number of bands, and names them
  await expect
    .poll(async () => Number(await page.locator('.ribbon-canvas').getAttribute('data-bands')), { timeout: 20_000 })
    .toBeGreaterThan(100)

  // it opens at 1700, and says what happened around then
  const year = page.locator('.year-label')
  await expect(year).toHaveText('1700')
  await expect(page.locator('.nearby .past')).toHaveText(/^1683 Ottomans turned back at Vienna/)
  await expect(page.locator('.nearby .next')).toHaveText(/^1707 England and Scotland unite/)
  await page.locator('.nearby .next').click()
  await expect(year).toHaveText('1707')
  await page.getByRole('button', { name: 'Close details' }).click()

  // clicking the ribbon scrubs the year
  const ribbon = page.locator('svg.ribbon')
  const rb = (await ribbon.boundingBox())!
  await page.mouse.click(rb.x + rb.width * 0.6, rb.y + rb.height * 0.5)
  await expect(year).not.toHaveText('1707')
  const afterScrub = await year.textContent()

  // the step button moves to the next recorded change
  await page.getByRole('button', { name: 'Next change' }).click()
  await expect(year).not.toHaveText(afterScrub!)
  // and the arrow keys still work after it
  const stepped = await year.textContent()
  await page.keyboard.press('ArrowRight')
  await expect(year).not.toHaveText(stepped!)

  // the time scale switches, and pressing the one in use changes nothing
  const scale = page.locator('.scale-toggle')
  await expect(scale).toHaveText('recent wider')
  await scale.click()
  await expect(scale).toHaveText('recent wider')
  await page.getByRole('button', { name: 'linear', exact: true }).click()
  await expect(scale).toHaveText('linear')

  // the map can be pressed through the year's figures, and the pencil beside them takes a typed one
  await expect(year).toHaveCSS('pointer-events', 'none')
  await page.getByRole('button', { name: 'Go to a year' }).click()
  await page.getByRole('textbox', { name: 'Go to year' }).fill('480 BC')
  await page.keyboard.press('Enter')
  await expect(year).toHaveText('480 BC')

  // search selects an entity and opens the info panel
  await page.fill('.search-box input', 'roman emp')
  // a screen reader presses the option itself, not what is written in it
  await page.locator('.search-results [role=option]').first().dispatchEvent('click')
  await expect(page.locator('.info-panel h2')).toHaveText(/Rome|Roman/)
  await expect(page.locator('.info-panel')).toContainText('km²')

  // wait for polygons before the visual record
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'test-results/smoke-desktop.png' })
})

test('land, sea and lakes have their colours even while the map moves, and the finer coast comes when it is needed', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => r.url().includes('/data/land') && asked.push(new URL(r.url()).pathname.split('/').at(-1)!))
  let arrive = () => {}
  const moving = new Promise<void>((resolve) => (arrive = resolve))
  await page.route('**/data/land.json*', async (route) => {
    await moving
    await route.continue()
  })
  await page.goto('')
  await expect(page.locator('.year-label')).toHaveText('1700', { timeout: 20_000 })
  const map = (await page.locator('.maplibregl-canvas').boundingBox())!
  const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
  const at = ([lon, lat]: number[]) => [map.x + map.width * (0.5 + lon / 360), map.y + map.height / 2 - (northing(lat) - northing(28)) * map.width]
  const colours = async (places: number[][]) => {
    const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const scale = info.width / page.viewportSize()!.width
    return places.map((place) => {
      const [x, y] = at(place).map((v) => Math.round(v * scale))
      return data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3).join()
    })
  }
  const [land, water] = ['238,237,234', '207,228,239']
  const [sahara, atlantic, caspian, victoria] = [[8, 23], [-40, 30], [50.7, 41.5], [33, -1]]
  // zoomed in and out about a place that stays under the pointer, the map does not come to rest
  await page.locator('.maplibregl-canvas').evaluate((el, [clientX, clientY]) => {
    let i = 0
    setInterval(() => el.dispatchEvent(new WheelEvent('wheel', { deltaY: i++ % 2 ? 40 : -40, clientX, clientY, bubbles: true, cancelable: true })), 50)
  }, at(sahara))
  await page.waitForTimeout(500)
  arrive()
  await expect.poll(() => colours([sahara]), { timeout: 8000, message: 'unclaimed land while the map moves' }).toEqual([land])
  await page.reload()
  await expect.poll(() => colours([sahara, atlantic, caspian, victoria]), { timeout: 15_000 }).toEqual([land, water, water, water])
  expect(asked).toEqual(['land.json', 'land.json'])
  for (let i = 0; i < 3; i++) {
    await page.locator('.maplibregl-ctrl-zoom-in').click()
    await page.waitForTimeout(500)
  }
  await expect.poll(() => asked).toEqual(['land.json', 'land.json', 'land-fine.json'])
})

test('the map paints the lakes, rivers and shores of the year', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
  /** the colours in a square around a place, once the map is close to it; the wheel leaves what is under the pointer where it is */
  const closeTo = async (year: number, [lon, lat]: number[], turns: number) => {
    await page.goto('about:blank') // or only the address would change
    await page.goto(`#y=${year}`)
    await expect(page.locator('.year-label')).toHaveText(String(year), { timeout: 20_000 })
    const map = (await page.locator('.maplibregl-canvas').boundingBox())!
    const [x, y] = [map.x + map.width * (0.5 + lon / 360), map.y + map.height / 2 - (northing(lat) - northing(28)) * map.width]
    await page.mouse.move(x, y)
    for (let i = 0; i < turns; i++) {
      await page.mouse.wheel(0, -300)
      await page.waitForTimeout(250)
    }
    return async (half: number) => {
      const clip = { x: Math.round(x) - half, y: Math.round(y) - half, width: 2 * half + 1, height: 2 * half + 1 }
      const { data } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      return Array.from({ length: data.length / 3 }, (_, i) => data.subarray(i * 3, i * 3 + 3).join())
    }
  }
  const go = async (year: number) => {
    await page.locator('.search-box input').fill(String(year))
    await page.keyboard.press('Enter')
    await expect(page.locator('.year-label')).toHaveText(String(year))
  }
  const [land, water, line] = ['238,237,234', '207,228,239', '159,193,211']
  // the middle of the Aral Sea, which has dried up
  let seen = await closeTo(1980, [60.3, 45.2], 2)
  await expect.poll(async () => (await seen(0))[0], { timeout: 15_000 }).toBe(water)
  await go(2000)
  await expect.poll(async () => (await seen(0))[0], { timeout: 15_000 }).toBe(land)
  // the Yellow River at Jinan, 170 km from the sea
  seen = await closeTo(2000, [117, 36.73], 6)
  const river = async () => (await seen(25)).filter((c) => c === line).length
  await expect.poll(river, { timeout: 15_000 }).toBeGreaterThan(20)
  await go(1500)
  await expect.poll(river, { timeout: 15_000 }).toBe(0)
  await go(2000)
  await expect.poll(river, { timeout: 15_000 }).toBeGreaterThan(20)
  // the coast by Varna, some km of which the source leaves out: the Ottoman colour runs on to the water, and nothing stays bare
  seen = await closeTo(1700, [27.95, 43.1], 6)
  await expect
    .poll(async () => {
      const around = await seen(60)
      return { sea: around.filter((c) => c === water).length > 1000, bare: around.includes(land), coloured: around.filter((c) => c !== water && c !== land && c !== line).length > 1000 }
    }, { timeout: 15_000 })
    .toEqual({ sea: true, bare: false, coloured: true })
  // the coast of Norway is redrawn when the finer coastline arrives, and not before
  let arrive = () => {}
  const held = new Promise<void>((resolve) => (arrive = resolve))
  await page.route('**/data/land-fine.json*', async (route) => {
    await held
    await route.continue()
  })
  seen = await closeTo(1700, [5.55, 60.11], 6)
  await page.waitForTimeout(3000)
  const wide = await seen(60)
  const redrawn = async () => (await seen(60)).filter((c, i) => c !== wide[i]).length
  await page.waitForTimeout(1000)
  expect(await redrawn()).toBe(0)
  arrive()
  await expect.poll(redrawn, { timeout: 15_000 }).toBeGreaterThan(1000)
  expect(problems).toEqual([])
})

test('every city of 1700 is marked on the opening map', async ({ page }) => {
  await page.goto('')
  await expect(page.locator('.nearby .past')).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(2500) // the names and rings come after the borders
  const map = (await page.locator('.maplibregl-canvas').boundingBox())!
  // the opening map is the world once from edge to edge, with 28 degrees north in the middle
  const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
  const at = ({ x, y }: { x: number; y: number }) => [map.x + map.width * (0.5 + x / 360), map.y + map.height / 2 - (northing(y) - northing(28)) * map.width]
  const covered = await page.locator('.header, .year-readout, .maplibregl-ctrl').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()))
  const cities = (JSON.parse(readFileSync('public/data/cities.json', 'utf8')) as { n: ByYear; x: number; y: number; f: number; t?: number }[])
    .filter((p) => p.f <= 1700 && (p.t ?? 1700) >= 1700)
    .map((p) => ({ n: valueIn(p.n, 1700), at: at(p) }))
    .filter(({ at: [x, y] }) => y > map.y && y < map.y + map.height && !covered.some((r) => x > r.left - 4 && x < r.right + 4 && y > r.top - 4 && y < r.bottom + 4))
  expect(cities.map(({ n }) => n)).toEqual(expect.arrayContaining(['Paris', 'Rome', 'Beijing', 'Cairo']))
  const unmarked: string[] = []
  const note = page.locator('.tooltip strong')
  for (const { n, at: [x, y] } of cities) {
    // where rings touch, the note is about the one on top
    const near = cities.filter((c) => Math.hypot(c.at[0] - x, c.at[1] - y) < 8).map((c) => c.n)
    await page.mouse.move(map.x + map.width - 200, map.y + 120)
    await page.mouse.move(x, y)
    await expect.poll(async () => near.includes((await note.count()) ? ((await note.first().textContent()) ?? '') : ''), { timeout: 1500, intervals: [20, 50, 100] }).toBe(true).catch(() => unmarked.push(n))
  }
  expect(unmarked).toEqual([])
  // a city that changed its name has the one of the year on screen
  const [x, y] = at({ x: 28.98, y: 41.03 })
  for (const [typed, name] of [['1929', 'Constantinople'], ['1931', 'Istanbul']]) {
    await page.locator('.search-box input').fill(typed)
    await page.keyboard.press('Enter')
    await expect(page.locator('.year-label')).toHaveText(typed)
    await page.mouse.move(map.x + map.width - 200, map.y + 120)
    await expect(async () => {
      await page.mouse.move(x + 3, y)
      await page.mouse.move(x, y)
      await expect(note).toHaveText(name, { timeout: 500 })
    }).toPass({ timeout: 15_000 })
  }
})

test('any year can be linked, disputed areas show both sources, and the ribbon zooms', async ({ page }) => {
  // 1641 was not one of the 52 dates the one-source map could show
  await page.goto('#y=1641&e=merina')
  await expect(page.locator('.year-label')).toHaveText('1641')

  // only one source draws a Merina kingdom this early: both figures and the ruling are given
  const check = page.locator('.cross-check')
  await expect(check).toContainText('historical-basemaps', { timeout: 20_000 })
  await expect(check).toContainText('not shown')
  await expect(check).toContainText('Their kingdom dates from about 1540')
  await expect(check.getByRole('link')).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Merina_Kingdom')

  // hatching can be switched off and on
  const hatch = page.getByRole('button', { name: 'Hatch where sources differ' })
  const on = await hatch.getAttribute('aria-pressed')
  await hatch.click()
  await expect(hatch).toHaveAttribute('aria-pressed', on === 'true' ? 'false' : 'true')

  // zooming in names more bands, and the overview strip shows which part is on screen
  await expect(page.locator('.stream-label').first()).toBeAttached({ timeout: 20_000 })
  await expect(page.locator('.overview-window')).toHaveCount(0)
  await page.getByRole('button', { name: 'Zoom in', exact: true }).first().click()
  await page.getByRole('button', { name: 'Zoom in', exact: true }).first().click()
  await expect(page.locator('.overview-window')).toHaveCount(1)
  await expect(page.locator('.ribbon-title')).toBeVisible()
  await expect(page.locator('.year-label')).toHaveText('1641')
})

test('a link, a typed year and the keys each do one thing', async ({ page }) => {
  await page.goto('#y=1400')
  const year = page.locator('.year-label')
  await expect(year).toHaveText('1400', { timeout: 20_000 })
  await expect(page.locator('.nearby .past')).toBeVisible()

  // the figures stay where they are when it plays, though the lines under them make way
  const top = () => year.evaluate((el) => el.getBoundingClientRect().top)
  const before = await top()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect(year).not.toHaveText('1400')
  expect(await top()).toBe(before)

  // a link opened while it plays is where it stops
  await page.goto('#y=1279&s=mongol-empire')
  await expect(page.locator('.info-panel h2')).toHaveText('Mongol Empire')
  await page.waitForTimeout(2500)
  await expect(year).toHaveText('1279')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await page.goto('#y=1400')
  await page.keyboard.press('Space')

  // opening the field stops it, and leaving the field as it was goes nowhere
  await page.getByRole('button', { name: 'Go to a year' }).click()
  const field = page.getByRole('textbox', { name: 'Go to year' })
  const opened = await field.inputValue()
  await page.locator('.search-box input').click()
  await expect(field).toHaveCount(0)
  await page.waitForTimeout(700)
  await expect(year).toHaveText(opened)
  // a press on the timeline while it is open takes the year pressed
  await page.getByRole('button', { name: 'Go to a year' }).click()
  const ribbon = (await page.locator('svg.ribbon').boundingBox())!
  await page.mouse.click(ribbon.x + ribbon.width * 0.3, ribbon.y + ribbon.height * 0.4)
  await expect(field).toHaveCount(0)
  await expect(year).toHaveText(/BC$/)

  // a link pasted over this one is followed, with its state or without
  await page.goto('#y=1279&s=mongol-empire')
  await expect(year).toHaveText('1279')
  await expect(page.locator('.info-panel h2')).toHaveText('Mongol Empire')
  await page.goto('#y=1500')
  await expect(year).toHaveText('1500')
  await expect(page.locator('.info-panel')).toHaveCount(0)

  // search from the keyboard: a year, a name further down the list, and one that is not there
  const search = page.locator('.search-box input')
  await search.fill('480 BC')
  await expect(page.locator('.search-results .name').first()).toHaveText('Go to 480 BC')
  await page.keyboard.press('Enter')
  await expect(year).toHaveText('480 BC')
  await search.fill('ro')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const third = await page.locator('.search-results .name').nth(2).textContent()
  await expect(page.locator('.search-results [aria-selected="true"] .name')).toHaveText(third!)
  await page.keyboard.press('Enter')
  await expect(page.locator('.info-panel h2')).toHaveText(third!)
  await search.fill('xyzzy')
  await expect(page.locator('.search-none')).toBeVisible()
  await search.fill('')

  // with the About text open, the keys scroll it and leave the map behind it alone
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: /^About/ }).click()
  const now = await year.textContent()
  await page.keyboard.press('Space')
  await expect.poll(() => page.locator('.modal').evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Play', exact: true, includeHidden: true })).toHaveCount(1)
  await expect(year).toHaveText(now!)
  await page.keyboard.press('Escape')
  await expect(page.locator('.modal')).toHaveCount(0)

  // the line between map and timeline moves with the keys as well
  const height = () => page.locator('.map-view').evaluate((el) => el.clientHeight)
  const was = await height()
  await page.locator('.split-divider').focus()
  await page.keyboard.press('ArrowUp')
  await expect.poll(height).toBeLessThan(was)
  // and in a low window never the other way
  await page.locator('.split-divider').dblclick()
  await page.setViewportSize({ width: 1280, height: 510 })
  const low = await height()
  await page.locator('.split-divider').focus()
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(300)
  expect(await height()).toBeLessThanOrEqual(low)
})

test('a link opened just after a change is not written over by it', async ({ page }) => {
  await page.goto('#y=1700')
  await expect(page.locator('.year-label')).toHaveText('1700', { timeout: 20_000 })
  // the address follows a change after a quarter of a second: open the next link at moments all through it
  for (let wait = 0; wait <= 300; wait += 30) {
    await page.goto('#y=1000&s=x-cyprus')
    await expect(page.locator('.info-panel h2')).toHaveText('Cyprus')
    await page.waitForTimeout(wait)
    await page.goto('#y=1270&s=mongol-empire')
    expect(await page.evaluate(() => location.hash), `after ${wait} ms`).toBe('#y=1270&s=mongol-empire')
    await expect(page.locator('.info-panel h2')).toHaveText('Mongol Empire')
  }
})

test('the arrow keys step the year and leave the map where it is', async ({ page }) => {
  await page.goto('')
  const map = page.locator('.maplibregl-canvas')
  await expect(page.locator('.nearby .past')).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(1500)
  const box = (await map.boundingBox())!
  // the ring of Paris is at the same place after the map has had the focus and the keys
  const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
  const paris = [box.x + box.width * (0.5 + 2.35 / 360), box.y + box.height / 2 - (northing(48.86) - northing(28)) * box.width]
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.35) // the Atlantic
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect(page.locator('.year-label')).not.toHaveText('1700')
  await page.waitForTimeout(800)
  await page.mouse.move(paris[0], paris[1])
  await expect(page.locator('.tooltip')).toContainText('Paris')
})

for (const [width, height, state] of [[1560, 940, ''], [768, 1024, '&s=rome'], [390, 844, '&s=rome'], [844, 390, '&s=rome']] as const)
  test(`a border file that does not load is said, not covered up with the last one, at ${width}x${height}`, async ({ page }) => {
    const missing = page.locator('.map-missing')
    const note = async () => (await page.locator('.tooltip').allTextContents()).join()
    await page.setViewportSize({ width, height })
    await page.goto(`#y=1700${state}`)
    await expect(page.locator('.year-label')).toHaveText('1700', { timeout: 20_000 })
    await page.waitForTimeout(1500)
    await expect(missing).toBeHidden()
    // Madagascar's Merina Kingdom is only in the second source, and drawn hatched
    const map = (await page.locator('.map-view').boundingBox())!
    const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
    const [x, y] = [map.x + map.width * (0.5 + 47.2 / 360), map.y + map.height / 2 - (northing(-17.6) - northing(28)) * map.width]
    // a pointer that rests where the map is not drawn yet is told nothing when it is
    const pointed = async () => {
      await page.mouse.move(x + 4, y)
      await page.mouse.move(x, y)
      await page.waitForTimeout(250)
      return note()
    }
    if (!state) await expect.poll(pointed, { timeout: 20_000 }).toContain('Merina')
    await page.route('**/data/states/**', (route) => route.abort())
    await page.goto(`#y=117${state}`)
    await expect(missing).toHaveText('The borders of this year did not load', { timeout: 30_000 })
    // in sight, whatever else is open: nothing lies over any part of it, and it lies over nothing
    const clear = await missing.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const over = (what: string) => {
        const o = document.querySelector(what)?.getBoundingClientRect()
        return o && r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top
      }
      const across = Array.from({ length: 9 }, (_, i) => r.left + 6 + ((r.width - 12) * i) / 8)
      return [across.every((x) => [r.top + 6, r.bottom - 6].every((y) => document.elementFromPoint(x, y) === el)), over('.info-panel') && innerHeight > 500]
    })
    expect(clear[0], 'nothing covers the message').toBe(true)
    expect(clear[1] ?? false, 'the message covers the details').toBe(false)
    if (!state) {
      // the hatched states of 1700 went with the others
      expect(await pointed()).not.toContain('Merina')
    }
    await page.unroute('**/data/states/**')
    await page.goto(`#y=200${state}`)
    await expect(missing).toBeHidden({ timeout: 20_000 })
  })

test('a state picked on the map leaves the view alone, and one picked by name does not wait for a slow file', async ({ page }) => {
  await page.goto('#y=1900')
  await expect(page.locator('.year-label')).toHaveText('1900', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  const map = (await page.locator('.map-view').boundingBox())!
  const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
  const at = (lon: number, lat: number) => [map.x + map.width * (0.5 + lon / 360), map.y + map.height / 2 - (northing(lat) - northing(28)) * map.width] as const
  const under = async ([x, y]: readonly [number, number]) => {
    await page.mouse.move(x + 3, y)
    await page.mouse.move(x, y)
    await page.waitForTimeout(250)
    return (await page.locator('.tooltip strong').allTextContents()).join()
  }
  // Japan lies where the details open: the map moves on by just enough to show it
  const japan = at(138.3, 36.2)
  await expect.poll(() => under(japan)).toContain('Japan')
  await page.mouse.click(...japan)
  await expect(page.locator('.info-panel h2')).toHaveText(/Japan/)
  const panel = (await page.locator('.info-panel').boundingBox())!
  expect(japan[0]).toBeGreaterThan(panel.x)
  await expect.poll(() => under([panel.x - 24, japan[1]]), { timeout: 5_000 }).toContain('Japan')
  await page.locator('.info-panel .close-btn').click()

  // Germany held Cameroon and New Guinea too, but a reader who points at Berlin is looking at Europe
  await page.goto('about:blank')
  await page.goto('#y=1900')
  await expect(page.locator('.year-label')).toHaveText('1900', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  const berlin = at(13.4, 52.3)
  await page.mouse.move(...berlin)
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -240)
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(700)
  const spots = [[-330, 60], [-170, 130], [0, 0], [90, 160], [150, -60]].map(([x, y]) => [berlin[0] + x, berlin[1] + y] as const)
  const seen = async () => {
    const all: string[] = []
    for (const spot of spots) all.push(await under(spot))
    return all
  }
  const before = await seen()
  expect(before[2]).toContain('German')
  expect(new Set(before).size).toBeGreaterThan(2)
  await page.mouse.click(...berlin)
  await expect(page.locator('.info-panel h2')).toHaveText(/German/)
  await page.waitForTimeout(1500)
  expect(await seen()).toEqual(before)

  // Portugal is framed with the land it began with, in a file of its own: here it never comes
  await page.goto('about:blank')
  await page.goto('#y=1700')
  await expect(page.locator('.year-label')).toHaveText('1700', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  await page.route('**/data/states/**', () => {})
  const middle = [map.x + 594, map.y + map.height / 2 + 20] as const
  expect(await under(middle)).not.toContain('Portug')
  await page.fill('.search-box input', 'portugal')
  await expect(page.locator('.search-results [role=option]').first()).toHaveCSS('cursor', 'pointer')
  await page.locator('.search-results [role=option]').first().click()
  await expect.poll(() => under(middle), { timeout: 6_000 }).toContain('Portug')
})

test('on a short phone the details keep clear of the search bar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 })
  for (const link of ['#y=1530&s=ottoman', '#y=1950&s=x-east-germany', '#y=1250&s=mongol-empire']) {
    await page.goto(link)
    await page.reload()
    const title = page.locator('.info-panel h2')
    await expect(title).toBeVisible({ timeout: 20_000 })
    await page.waitForTimeout(300)
    const bar = (await page.locator('.header').boundingBox())!
    for (const pulledUp of [false, true]) {
      if (pulledUp) await page.locator('.sheet-grip').click()
      expect((await title.boundingBox())!.y, `${link}${pulledUp ? ', pulled up' : ''}`).toBeGreaterThanOrEqual(bar.y + bar.height)
    }
  }
  // what the two sources say is there without pulling anything up
  await page.goto('#y=1530&s=ottoman')
  await page.reload()
  await expect(page.locator('.source-note')).toHaveText('Sources differ 1.9×')
  await page.locator('.source-note').click()
  await expect(page.locator('.cross-check')).toContainText('5.28 million km²')
})

test('mobile layout: horizontal ribbon below the map', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('#y=1500')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 20_000 })
  await expect
    .poll(async () => Number(await page.locator('.ribbon-canvas').getAttribute('data-bands')), { timeout: 20_000 })
    .toBeGreaterThan(100)
  const map = (await page.locator('.map-wrap').boundingBox())!
  const ribbon = (await page.locator('.ribbon-panel').boundingBox())!
  expect(ribbon.y).toBeGreaterThan(map.y) // ribbon sits below the map
  expect(ribbon.width).toBeGreaterThan(ribbon.height) // horizontal orientation
  expect(ribbon.width).toBeLessThanOrEqual(390) // the whole timeline is on screen
  // no header, map or ribbon content may push the page wider than the device
  for (const width of [320, 390, 600, 768]) {
    await page.setViewportSize({ width, height: 844 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `page width at ${width}px` })
      .toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(2000)
  await page.screenshot({ path: 'test-results/smoke-mobile.png' })
})

test('the ribbon tooltip, details and search say what is true for the year', async ({ page }) => {
  // 2000 BC: Rome is not on the map, and its band is described in the year pointed at
  await page.goto('#y=-2000')
  const rome = page.locator('.stream-label[data-label="rome"]')
  await expect(rome).toBeAttached({ timeout: 20_000 })
  const at = (await rome.boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  const tooltip = page.locator('.tooltip')
  await expect(tooltip).toContainText('Rome')
  await expect(tooltip).toContainText(/AD \d+: [\d.]+ million km² · \d+%/)
  await expect(tooltip).not.toContainText('not counted')

  // between Egypt's two stretches of rule, the panel names who held it that year
  await page.goto('#y=1500&s=egypt')
  await page.reload()
  await expect(page.locator('.year-label')).toHaveText('1500')
  await expect(page.locator('.info-panel')).toContainText('In 1500 most of its land is counted under Mamluk Sultanate')

  // before a colony is recorded by itself, the panel says where its land is counted
  await page.goto('#y=1920&e=canada')
  await page.reload()
  await expect(page.locator('.info-panel')).toContainText('Its land is counted under Britain')
  await page.goto('#y=1976&s=portuguese-africa')
  await page.reload()
  await expect(page.locator('.info-panel')).toContainText('Most of its land is counted under Angola')

  // stepping to a year before the state existed, and reloading, keeps it open
  await page.goto('#y=1965&s=algeria-modern')
  await page.reload()
  await expect(page.locator('.info-panel h2')).toHaveText('Algeria')
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/y=19(5|6[0-4])\d?&s=algeria-modern/)
  await page.reload()
  await expect(page.locator('.info-panel h2')).toHaveText('Algeria')

  // the word beside a figure is about that figure: it names the year the sources were compared in, and
  // is left out where the state was not there or was another size
  for (const [link, said] of [['#y=1705&s=ottoman', /^Sources .+ in 1700$/], ['#y=1943&s=germany', null], ['#y=1846&s=portugal', null]] as const) {
    await page.goto(link)
    await expect(page.locator('.cross-check')).toBeVisible()
    if (said) await expect(page.locator('.source-note')).toHaveText(said)
    else await expect(page.locator('.source-note')).toHaveCount(0)
  }
  await page.goto('#y=1949&s=china-modern')
  await expect(page.locator('.info-panel')).toContainText('Not on the map in 1949. Our source first shows it in 1950.')
  // a link from when the map called northern Iraq Mitanni 1,500 years early
  await page.goto('#y=-3000&s=mitanni')
  await expect(page.locator('.info-panel')).toContainText('Not on the map in 3000 BC. Our source first shows it in 1500 BC.')
  // the second source draws this one long before the first, and the map with it
  await page.goto('#y=1700&s=canada')
  await expect(page.locator('.info-panel')).toContainText('Cliopatria first shows it in 1932, and historical-basemaps, with our corrections, in 1815.')
  // these before the year on screen, which is in between, while our map gives the land to others
  for (const [link, said] of [
    ['#y=1700&s=x-moldova', 'Cliopatria first shows it in 1992, and historical-basemaps, with our corrections, in 1400.'],
    ['#y=1000&s=x-cyprus', 'Cliopatria first shows it in 1961, and historical-basemaps, with our corrections, in AD 800.'],
  ]) {
    await page.goto(link)
    await expect(page.locator('.info-panel')).toContainText(said)
  }

  // a published figure keeps its own author and year
  await page.goto('#y=1270&e=mongol-empire')
  await page.reload()
  await expect(page.locator('.info-panel')).toContainText('in 1270 (Turchin et al. 2006)', { timeout: 20_000 })
  await expect(page.locator('.info-panel')).toContainText('in 1309 (Taagepera 1997)')

  // a name the first version could find, and one it could not
  for (const [query, name, heading] of [
    ['hawaii', /Hawa/, /Hawa/],
    ['east germany', /^East Germany$/, /German/],
  ] as const) {
    await page.fill('.search-box input', query)
    await expect(page.locator('.search-results .name').first()).toHaveText(name)
    await page.locator('.search-results [role=option]').first().click()
    await expect(page.locator('.info-panel h2')).toHaveText(heading)
  }
})

for (const [width, height] of [[390, 844], [667, 375]])
  test(`a state tapped where the details open stays in sight, or at least in place, at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('#y=1900')
    await expect(page.locator('.year-label')).toHaveText('1900', { timeout: 20_000 })
    await page.waitForTimeout(1500)
    const under = async (x: number, y: number) => {
      await page.mouse.move(x + 3, y)
      await page.mouse.move(x, y)
      await page.waitForTimeout(250)
      return (await page.locator('.tooltip strong').allTextContents()).join()
    }
    const map = (await page.locator('.map-view').boundingBox())!
    // under the search bar and left of the credits: all that the details leave of a small phone held sideways
    const strip = async () => {
      const all: string[] = []
      for (let x = 40; x < 350; x += 30) all.push(await under(x, 69))
      return all
    }
    const before = height < 500 ? await strip() : []
    // low on the map, where the details come up from below
    const [x, y] = height < 500 ? [310, 105] : [187, map.y + map.height * 0.78]
    const name = await under(x, y)
    expect(name).not.toBe('')
    await page.mouse.click(x, y)
    const panel = (await page.locator('.info-panel').boundingBox())!
    expect(y).toBeGreaterThan(panel.y)
    await page.waitForTimeout(900)
    if (height < 500) {
      expect(new Set(before).size).toBeGreaterThan(2)
      expect(await strip()).toEqual(before)
    } else expect(await under(x, panel.y - 30)).toBe(name)
  })

test('Focus says what it shades: all of a short life, and 24 dates of a long one', async ({ page }) => {
  await page.goto('#y=1250&s=mongol-empire')
  const focus = page.locator('.focus-btn')
  await focus.click()
  await expect(page.locator('.focus-note')).toHaveText('Shaded on the map: all the land it held, 1206 – 1293')
  await focus.click()
  await expect(page.locator('.focus-note')).toHaveCount(0)
  await page.goto('#y=2024&s=greece-modern')
  await focus.click()
  await expect(page.locator('.focus-note')).toHaveText('Shaded on the map: its land at 24 dates, peak included, 1800 – 2024')
  // and the map draws them: what goes when Focus ends is the land about Smyrna and in Thrace that Greece held in 1920
  const map = (await page.locator('.maplibregl-canvas').boundingBox())!
  const clip = { ...map, width: (await page.locator('.info-panel').boundingBox())!.x - map.x - 10 }
  const seen = async () => sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
  // once it has come to rest, and is not the picture that it must differ from
  const settled = async (other?: Buffer) => {
    let last = await seen()
    await expect(async () => {
      const now = await seen()
      const still = now.equals(last)
      last = now
      expect(still && !(other && now.equals(other))).toBe(true)
    }).toPass({ intervals: [1000], timeout: 30_000 })
    return last
  }
  await page.waitForTimeout(3000)
  const on = await settled()
  await focus.click()
  const off = await settled(on)
  // the most of it side by side, for old borders go too, but are thin lines
  let [run, widest] = [0, 0]
  for (let i = 0; i < on.length; i += 3) {
    run = Math.abs(on[i] - off[i]) + Math.abs(on[i + 1] - off[i + 1]) + Math.abs(on[i + 2] - off[i + 2]) > 12 ? run + 1 : 0
    widest = Math.max(widest, run)
  }
  expect(widest, 'px of land in a row').toBeGreaterThan(40)
})

test('each map stays up as long as the speed button says', async ({ page }) => {
  await page.goto('#y=1700')
  const label = page.locator('.year-label')
  await expect(label).toHaveText('1700', { timeout: 20_000 })
  const speed = page.locator('.speed-btn')
  await expect(speed).toHaveText('1×')
  // note when the year changes, by the page's own clock
  await label.evaluate((el) => {
    const seen: [string, number][] = ((window as unknown as { seen: [string, number][] }).seen = [])
    new MutationObserver(() => {
      if (seen.at(-1)?.[0] !== el.textContent) seen.push([el.textContent!, performance.now()])
    }).observe(el, { childList: true, characterData: true, subtree: true })
  })
  const seen = () => page.evaluate(() => (window as unknown as { seen: [string, number][] }).seen)
  const holds: [string, string, number][] = [['1×', '2 seconds', 2000], ['2×', '1 second', 1000], ['4×', '0.5 seconds', 500], ['½×', '4 seconds', 4000]]
  for (const [name, words, hold] of holds) {
    await expect(speed).toHaveText(name)
    await expect(speed).toHaveAttribute('title', `Playback speed: each map stays up ${words}`)
    const from = (await seen()).length
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(async () => (await seen()).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(from + 3)
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    const times = (await seen()).slice(from).map(([, at]) => at)
    // a slow machine may take longer to draw, but none may cut a map short
    const gaps = times.slice(1).map((at, i) => at - times[i])
    expect(Math.max(...gaps), name).toBeGreaterThan(hold * 0.9)
    expect(gaps.reduce((a, b) => a + b, 0) / gaps.length, name).toBeGreaterThan(hold * 0.8)
    await speed.click()
  }
})

test('a click on the size chart wins over playback', async ({ page }) => {
  await page.goto('#y=1000&e=byzantium')
  const chart = page.locator('.sparkline')
  await expect(chart).toBeVisible({ timeout: 20_000 })
  // at the fastest speed, where a step is most often on its way
  const speed = page.locator('.speed-btn')
  while ((await speed.textContent()) !== '4×') await speed.click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const box = (await chart.boundingBox())!
  // while a step is loading its map, go to the end of the record, in the 1400s
  for (let i = 0; i < 3; i++) {
    await page.mouse.click(box.x + box.width * 0.97, box.y + box.height / 2)
    const clicked = Number(await page.locator('.year-label').textContent())
    expect(clicked).toBeGreaterThan(1350)
    await page.waitForTimeout(1200)
    expect(Number(await page.locator('.year-label').textContent())).toBeGreaterThanOrEqual(clicked)
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2)
    await page.waitForTimeout(700)
  }
})

test('on a phone, tapping an event shows its note', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await page.goto('#y=1500')
  // on a phone a press means the events around it: near 3100 BC there is only one
  const mark = page.locator('.event-mark[data-year="-3100"]')
  await expect(mark).toBeAttached({ timeout: 20_000 })
  const at = (await mark.boundingBox())!
  await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
  const note = page.locator('.tooltip-event')
  await expect(note.first()).toBeVisible()
  await expect(note).toHaveCount(0, { timeout: 5_000 })
  // the next tap, wherever it lands, puts the note away at once
  await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
  await expect(note.first()).toBeVisible()
  await page.touchscreen.tap(195, 40)
  await expect(note).toHaveCount(0, { timeout: 1_000 })
  // the last round year is on the axis even here
  await expect(page.locator('.tick-text', { hasText: /^2000$/ })).toHaveCount(1)
  // where many are close together, the note lists the first of them, without telling a finger to click
  const box = (await page.locator('.event-mark[data-year="1863"]').first().boundingBox())!
  await page.touchscreen.tap(box.x, box.y + box.height / 2)
  await expect(page.locator('.tooltip')).toContainText(/and \d+ more$/)
  // after a tap on a battle on the map, the browser reports the pointer leaving
  // the map as the ribbon is tapped: that must not close the ribbon's note
  await page.goto('about:blank')
  await page.goto('#y=1815')
  await expect(page.locator('.year-label')).toHaveText('1815', { timeout: 20_000 })
  const map = (await page.locator('.map-view').boundingBox())!
  await expect(async () => {
    await page.touchscreen.tap(map.x + map.width / 2 - 126, map.y + map.height / 2 - 124) // Waterloo
    await expect(note).toContainText('Waterloo', { timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
  const other = (await mark.boundingBox())!
  await page.touchscreen.tap(other.x + other.width / 2, other.y + other.height / 2)
  await expect(note).toHaveCount(1)
  await expect(note).not.toContainText('Waterloo')
  await page.waitForTimeout(400)
  await expect(note).toHaveCount(1)
  await context.close()
})

test('on a phone, a city says what it is to the first tap and opens its article with the next', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const note = page.locator('.tooltip')
  const tapParis = async () => {
    await page.goto('about:blank')
    await page.goto('#y=1700')
    await expect(page.locator('.year-label')).toHaveText('1700', { timeout: 20_000 })
    await page.waitForTimeout(2500)
    const view = (await page.locator('.map-view').boundingBox())!
    const northing = (lat: number) => Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
    const world = 512 * 2 ** 1.4
    const paris = [view.x + view.width / 2 + ((2.35 - 38) / 360) * world, view.y + view.height / 2 - (northing(48.86) - northing(25)) * world] as const
    await page.touchscreen.tap(...paris)
    await expect(note).toHaveText(/^Parisinhabited from .* · tap again for Wikipedia$/)
    await page.waitForTimeout(700) // two quick taps zoom in
    return { paris, view }
  }
  const { paris, view } = await tapParis()
  expect(context.pages()).toHaveLength(1)
  const article = context.waitForEvent('page')
  await page.touchscreen.tap(...paris)
  await (await article).close()

  // the note goes as soon as a finger is put to the timeline, or drags the map: it does not ride along
  const touch = await context.newCDPSession(page)
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const band = (await page.locator('.ribbon-canvas').boundingBox())!
  for (const [x, y, dragged] of [[band.x + 150, band.y + 60, 0], [view.x + 250, view.y + view.height * 0.7, 6]]) {
    await tapParis()
    await finger('touchStart', x, y)
    for (let i = 1; i <= dragged; i++) await finger('touchMove', x + i * 6, y)
    await expect(note.filter({ hasText: 'Paris' })).toHaveCount(0, { timeout: 700 })
    await finger('touchEnd')
  }
  await context.close()
})
