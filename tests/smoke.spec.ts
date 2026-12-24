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
