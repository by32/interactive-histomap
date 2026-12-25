import { test, expect } from '@playwright/test'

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

  // it opens where Sparks' original does
  const year = page.locator('.year-label')
  await expect(year).toHaveText('2000 BC')

  // clicking the ribbon scrubs the year
  const ribbon = page.locator('svg.ribbon')
  const rb = (await ribbon.boundingBox())!
  await page.mouse.click(rb.x + rb.width * 0.6, rb.y + rb.height * 0.5)
  await expect(year).not.toHaveText('2000 BC')
  const afterScrub = await year.textContent()

  // the step button moves to the next recorded change
  await page.getByRole('button', { name: 'Next change' }).click()
  await expect(year).not.toHaveText(afterScrub!)

  // time-scale toggle switches modes
  const toggle = page.locator('.scale-toggle')
  await expect(toggle).toHaveText('linear')
  await toggle.click()
  await expect(toggle).toHaveText('compressed')

  // search selects an entity and opens the info panel
  await page.fill('.search-box input', 'roman emp')
  await page.locator('.search-results button').first().click()
  await expect(page.locator('.info-panel h2')).toHaveText(/Rome|Roman/)
  await expect(page.locator('.info-panel')).toContainText('km²')

  // wait for polygons before the visual record
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'test-results/smoke-desktop.png' })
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
  const hatch = page.getByRole('button', { name: 'Hatch disputed areas' })
  const on = await hatch.getAttribute('aria-pressed')
  await hatch.click()
  await expect(hatch).toHaveAttribute('aria-pressed', on === 'true' ? 'false' : 'true')

  // zooming in names more bands, and the overview strip shows which part is on screen
  await expect(page.locator('.stream-label').first()).toBeAttached({ timeout: 20_000 })
  await expect(page.locator('.overview-window')).toHaveCount(0)
  await page.getByRole('button', { name: 'Zoom in', exact: true }).first().click()
  await page.getByRole('button', { name: 'Zoom in', exact: true }).first().click()
  await expect(page.locator('.overview-window')).toHaveCount(1)
  await expect(page.locator('.year-label')).toHaveText('1641')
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
  // 2000 BC: Rome's band is on the ribbon, but not on the map
  await page.goto('#y=-2000')
  const rome = page.locator('.stream-label[data-label="rome"]')
  await expect(rome).toBeAttached({ timeout: 20_000 })
  const at = (await rome.boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  const tooltip = page.locator('.tooltip')
  await expect(tooltip).toContainText('Rome')
  await expect(tooltip).toContainText('750 BC')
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

  // a published figure keeps its own author and year
  await page.goto('#y=1270&e=mongol-empire')
  await page.reload()
  await expect(page.locator('.info-panel')).toContainText('in 1270 (Turchin et al. 2006)')
  await expect(page.locator('.info-panel')).toContainText('in 1309 (Taagepera 1997)')

  // a name the first version could find, and one it could not
  for (const [query, name, heading] of [
    ['hawaii', /Hawa/, /Hawa/],
    ['east germany', /^East Germany$/, /German/],
  ] as const) {
    await page.fill('.search-box input', query)
    await expect(page.locator('.search-results .name').first()).toHaveText(name)
    await page.locator('.search-results button').first().click()
    await expect(page.locator('.info-panel h2')).toHaveText(heading)
  }
})

test('a click on the size chart wins over playback', async ({ page }) => {
  await page.goto('#y=1000&e=byzantium')
  const chart = page.locator('.sparkline')
  await expect(chart).toBeVisible({ timeout: 20_000 })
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
  // the note belongs to the dot itself: a lone event, not a cluster to zoom into
  const dot = page.locator('.event-markers .event-dot').first()
  await expect(dot).toBeAttached({ timeout: 20_000 })
  const at = (await dot.boundingBox())!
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
  // a cluster lists its first events, without telling a finger to click
  const cluster = page.locator('.event-cluster', { hasText: /^[1-9]\d$/ }).first()
  const box = (await cluster.boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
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
  const other = (await page.locator('.event-markers .event-dot').first().boundingBox())!
  await page.touchscreen.tap(other.x + other.width / 2, other.y + other.height / 2)
  await expect(note).toHaveCount(1)
  await expect(note).not.toContainText('Waterloo')
  await page.waitForTimeout(400)
  await expect(note).toHaveCount(1)
  await context.close()
})
