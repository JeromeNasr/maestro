import { createRequire } from 'node:module'
import { expect, test, type Page } from '@playwright/test'

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as typeof import('@tonejs/midi')

/** A name without a single place to break it, as people's own files have. */
const ENDLESS = 'Donaudampfschifffahrtsgesellschaftskapitaensmuetzenabzeichen'
function file() {
  const m = new Midi()
  m.header.setTempo(120)
  const t = m.addTrack()
  t.name = `${ENDLESS}violoncello`
  t.instrument.number = 42
  for (let i = 0; i < 240; i++) t.addNote({ midi: 45 + (i % 7), ticks: i * 240, durationTicks: 200, velocity: 0.7 })
  return { name: `${ENDLESS}.mid`, mimeType: 'audio/midi', buffer: Buffer.from(m.toArray()) }
}

/** With everything unfolded: how far the page sticks out, and the texts squeezed into a column of a few letters. */
async function faults(page: Page) {
  return page.evaluate(() => {
    document.querySelectorAll('details').forEach((d) => (d.open = true))
    const squeezed = [...document.querySelectorAll('main p, main span, main h1, main h2, main h3, main td')].filter((e) => {
      const own = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('').trim()
      const box = e.getBoundingClientRect()
      const size = parseFloat(getComputedStyle(e).fontSize)
      return own.length >= 25 && box.width > 0 && !e.closest('.sr-only') && box.width < size * 6 && box.height > size * 5
    })
    return { sticksOut: Math.max(0, document.documentElement.scrollWidth - innerWidth), squeezed: squeezed.map((e) => e.textContent!.slice(0, 60)) }
  })
}

for (const width of [320, 390]) {
  test(`${width} px wide: nothing sticks out or is squeezed, also with an endless file name`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    for (const path of ['/', '/air', '/orchestra', '/academy', '/library']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      expect(await faults(page), path).toEqual({ sticksOut: 0, squeezed: [] })
    }
    await page.getByLabel('MIDI file').setInputFiles(file())
    await expect(page.getByTestId('own-file')).toContainText('Loaded')
    expect(await faults(page), 'library with the file').toEqual({ sticksOut: 0, squeezed: [] })
    await page.getByRole('link', { name: 'Open studio' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText(ENDLESS)
    await expect(page.locator('td', { hasText: 'violoncello' })).toBeAttached() // (in a closed fold)
    expect(await faults(page), 'studio').toEqual({ sticksOut: 0, squeezed: [] })
    // a finger can use them
    expect((await page.getByRole('slider', { name: 'Strings volume' }).boundingBox())!.width).toBeGreaterThan(180)
    expect((await page.getByRole('progressbar', { name: /progress through/i }).boundingBox())!.width).toBeGreaterThan(180)
  })
}
