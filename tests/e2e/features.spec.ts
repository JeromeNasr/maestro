import { expect, test } from '@playwright/test'
import { createRequire } from 'node:module'
import { instrumentCamera } from './helpers'

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as typeof import('@tonejs/midi')

function waltz(): Buffer {
  const m = new Midi()
  m.header.setTempo(90)
  m.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] })
  const t = m.addTrack()
  t.instrument.number = 40 // violin
  for (let i = 0; i < 48; i++) t.addNote({ midi: 62 + [0, 2, 4, 5, 7, 5, 4, 2][i % 8], time: i * (60 / 90), duration: 0.5, velocity: 0.7 })
  return Buffer.from(m.toArray())
}

test.beforeEach(async ({ page }) => {
  await instrumentCamera(page)
})

test('conduct your own MIDI file: load it, see it in the score view, play it, and tap the tempo', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/library')
  await page.getByLabel('MIDI file').setInputFiles({ name: 'my_waltz.mid', mimeType: 'audio/midi', buffer: waltz() })
  await expect(page.getByTestId('own-file')).toContainText('Loaded “my waltz”')
  await expect(page.getByTestId('selection-summary')).toContainText('my waltz')
  await page.getByRole('link', { name: 'Open studio' }).click()
  await page.getByRole('radio', { name: 'Score' }).click()
  await expect(page.getByTestId('score-view')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /No camera\? Tap the beat/ }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 90_000 })
  // the score view really draws the notes (not a blank canvas)
  await expect.poll(() => page.getByTestId('score-view').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let notes = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 80 && d[i + 2] < 120 && d[i + 3] > 200) notes++ // the strings' orange
    return notes
  })).toBeGreaterThan(50)
  // keyboard conducting: four taps 500 ms apart read as ~120 BPM
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('t')
    await page.waitForTimeout(500)
  }
  const bpm = Number((await page.getByTestId('tap-bpm').innerText()).replace(/\D/g, ''))
  expect(bpm).toBeGreaterThan(105)
  expect(bpm).toBeLessThan(135)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('practice goal counts beats from the virtual conductor, and the saved trace holds no images', async ({ page }) => {
  await page.goto('/studio')
  await page.getByRole('button', { name: 'Practice goal' }).click()
  await page.getByRole('radio', { name: 'Clean beats' }).click()
  await page.getByRole('button', { name: 'Virtual conductor' }).click()
  await expect.poll(async () => Number((await page.getByTestId('practice-run').innerText()).split('/')[0]), { timeout: 30_000 }).toBeGreaterThan(2)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save a trace/ }).click()])
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8')
  const trace = JSON.parse(text)
  expect(trace.kind).toBe('tracking-trace')
  expect(trace.frames.length).toBeGreaterThan(10)
  expect(text).not.toMatch(/data:image|base64/)
  expect(Object.keys(trace.frames[0]).sort()).toEqual(expect.arrayContaining(['t', 'r', 'l', 'state', 'bpm']))
})

test('with a single camera there is no camera picker to confuse anyone', async ({ page }) => {
  await page.goto('/studio')
  await expect(page.getByLabel('Camera', { exact: true })).toHaveCount(0)
})
