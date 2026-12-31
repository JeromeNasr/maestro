import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { ctxStates, trackAudioContexts } from './helpers'

test('front page: the opening of Beethoven’s Fifth really sounds, and no sound is fetched before the click', async ({ page }) => {
  const samples: string[] = []
  page.on('request', (r) => { if (r.url().includes('/samples/')) samples.push(r.url()) })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(samples).toEqual([])
  const b = page.getByRole('button', { name: /Hear Beethoven/ })
  await b.click()
  await expect(b).toBeDisabled()
  await expect.poll(() => samples.filter((u) => u.endsWith('.opus') || u.endsWith('.ogg')).length).toBeGreaterThan(2)
  await expect(b).toBeEnabled({ timeout: 30_000 }) // it ends by itself
})

test('front page: an instrument asked for just before leaving does not start on the next page', async ({ page }) => {
  await trackAudioContexts(page)
  await page.route('**/instrumentPreview*.js', async (r) => {
    await new Promise((x) => setTimeout(x, 400))
    await r.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Hear the clarinets' }).click()
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Library' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/choose your repertoire/i)
  await page.waitForTimeout(1500)
  expect((await ctxStates(page)).filter((s) => s !== 'closed')).toEqual([])
})

test('perform, hear the encore, save the poster, and use the concert view', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/studio')
  await page.getByRole('button', { name: 'Virtual conductor' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 60_000 })

  await page.getByRole('button', { name: 'Concert view' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-concert', /.*/)
  await expect(page.getByRole('button', { name: 'Leave concert view' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Emergency controls' })).toBeVisible() // stopping is always possible
  await page.waitForTimeout(8000)
  await page.getByRole('button', { name: 'Leave concert view' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-concert', /.*/)

  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByTestId('session-summary')).toBeVisible()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as a poster' }).click()])
  const png = await readFile((await d.path())!)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350])

  await page.getByRole('button', { name: /^Encore/ }).click()
  await expect(page.getByTestId('encore-status')).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => Number(await page.getByRole('meter', { name: 'Strings output level' }).getAttribute('aria-valuenow')), { timeout: 15_000 }).toBeGreaterThan(0.05)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('encore-status')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('inner pulse: clicks, then silence, then an honest reading of the taps', async ({ page }) => {
  await page.goto('/academy')
  const s = page.getByTestId('inner-pulse')
  await s.getByRole('slider').fill('120')
  await s.getByRole('button', { name: 'Play the clicks' }).click()
  await expect(s.getByText(/On your own now/)).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => new Promise<void>((done) => { // taps at 120 BPM from the page's own clock
    const b = document.querySelector('[aria-label="Tap in the silence"]')!
    let n = 0
    const t0 = performance.now()
    const go = () => { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); if (++n >= 16) done(); else setTimeout(go, t0 + n * 500 - performance.now()) }
    go()
  }))
  await expect(page.getByTestId('pulse-result')).toContainText(/almost exactly|Few listeners/)
})

for (const [how, press] of [
  ['the page gets the key', (page: Page) => page.keyboard.press('Escape')],
  // In real full screen the browser keeps Esc for itself, and all the page sees is that it no longer fills the screen.
  ['the browser keeps the key', (page: Page) => page.evaluate(() => document.exitFullscreen())],
] as const) {
  test(`Esc in the concert view stops the music and gives the page back: ${how}`, async ({ page }) => {
    await page.goto('/studio')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Concert view' }).click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await press(page)
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
    await expect(page.locator('html')).not.toHaveAttribute('data-concert', /.*/)
  })
}

test('leaving the concert view with its button does not stop the music', async ({ page }) => {
  await page.goto('/studio')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Concert view' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await page.getByRole('button', { name: 'Leave concert view' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await page.waitForTimeout(300)
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled()
})
