import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('air instrument: press, drag, let go, and a whole tune by keyboard', async ({ page }) => {
  await page.goto('/air')
  const field = page.getByTestId('air-field')
  const box = (await field.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8)
  await page.mouse.down()
  await expect(field).toHaveAttribute('data-lane', '0', { timeout: 30_000 })
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.2)
  await expect(field).toHaveAttribute('data-lane', '7')
  await page.mouse.up()
  await expect(field).toHaveAttribute('data-lane', '')

  await page.getByLabel('Notes').selectOption('jacques')
  await expect(field).toHaveAttribute('data-sound', 'ready')
  await page.getByRole('heading', { level: 1 }).click() // leave the list, or the keys would choose from it
  // do re mi do-do re mi do, mi fa sol, mi fa sol: the repeated do sounds again by itself while the key is held
  for (const [k, reached] of [['a', 1], ['s', 2], ['d', 3], ['a', 5], ['s', 6], ['d', 7], ['a', 8], ['d', 9], ['f', 10], ['g', 11], ['d', 12], ['f', 13], ['g', 14]] as const) {
    await page.keyboard.down(k)
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(reached))
    await page.keyboard.up(k)
  }
  await expect(page.getByText('That was Frère Jacques.')).toBeVisible()
})

test('air drums sound when clicked, and the camera is released on leaving', async ({ page }) => {
  await page.goto('/air')
  await page.getByRole('radio', { name: 'Drums' }).click()
  await page.getByRole('button', { name: 'Snare drum' }).click()
  await expect(page.getByTestId('air-field')).toHaveAttribute('data-hits', '1', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Play with my hands' }).click()
  await expect(page.getByRole('button', { name: 'Stop camera' })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Stop camera' }).click()
  await expect(page.getByRole('button', { name: 'Play with my hands' })).toBeEnabled()
})

test('a twist changes who plays, and the orchestra tunes', async ({ page }) => {
  await page.goto('/studio')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Tune the orchestra' }).click()
  await expect(page.getByRole('button', { name: 'Stop tuning' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Tune the orchestra' })).toBeVisible({ timeout: 15_000 })
  await page.getByLabel('Twist').selectOption('tubas')
  await expect(page.getByTestId('twist-says')).toContainText('all on tuba')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 60_000 })
  await expect(page.getByLabel('Twist')).toBeDisabled()
  await expect.poll(() => page.getByTestId('position').getAttribute('data-bar'), { timeout: 20_000 }).toBe('2')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Twist')).toBeEnabled()
})

test('loop: record a layer, hear it repeat, save it as a sound file that is not silent', async ({ page }) => {
  await page.goto('/air')
  const loop = page.getByTestId('loop')
  await loop.getByRole('button', { name: 'Record a layer' }).click()
  await expect(loop).toHaveAttribute('data-rec', 'on', { timeout: 30_000 })
  for (const k of ['a', 'd', 'g']) {
    await page.keyboard.down(k)
    await page.waitForTimeout(900)
    await page.keyboard.up(k)
  }
  await expect(page.getByTestId('air-field')).toHaveAttribute('data-layers', '1', { timeout: 20_000 })
  const file = page.waitForEvent('download')
  await loop.getByRole('button', { name: 'Save as a sound file' }).click()
  const d = await file
  expect(d.suggestedFilename()).toBe('my-maestro-loop.wav')
  const wav = readFileSync(await d.path())
  let peak = 0
  for (let i = 44; i + 1 < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)))
  expect(peak).toBeGreaterThan(1500)
  expect(peak).toBeLessThan(32767)
  expect(wav.length).toBeGreaterThan(44_100 * 4 * 20)
  // kept for next time, silent until asked
  await page.reload()
  await expect(page.getByTestId('air-field')).toHaveAttribute('data-layers', '1')
  await loop.getByRole('button', { name: 'Play the loop' }).click()
  await expect(loop.getByRole('button', { name: 'Stop the loop' })).toBeEnabled({ timeout: 30_000 })
  await loop.getByRole('button', { name: 'Remove Violins' }).click()
  await expect(loop.getByRole('button', { name: 'Record a layer' })).toBeEnabled()
})

test('echo: a wrong note ends it and it can be tried again', async ({ page }) => {
  await page.goto('/air')
  const field = page.getByTestId('air-field')
  await page.getByLabel('Notes').selectOption('echo')
  const echo = page.getByTestId('echo')
  await expect.poll(() => field.getAttribute('data-lane'), { timeout: 30_000, intervals: [50] }).not.toBe('')
  const lane = Number(await field.getAttribute('data-lane'))
  await expect(echo).toHaveAttribute('data-phase', 'repeat')
  await page.getByRole('heading', { level: 1 }).click()
  await page.keyboard.down('asdfghjk'[lane])
  await expect(echo).toContainText('Your best is 1')
  await page.keyboard.up('asdfghjk'[lane])
  await expect(echo).toHaveAttribute('data-phase', 'repeat', { timeout: 10_000 })
  const wrong = lane === 7 ? 0 : 7
  await page.keyboard.down('asdfghjk'[lane]) // the first note right again, then one that is out of reach of the second
  await expect(echo).toContainText('1 of 2')
  await page.keyboard.up('asdfghjk'[lane])
  await page.keyboard.down('asdfghjk'[Math.abs(wrong - lane) > 3 ? wrong : 0])
  await expect(echo).toHaveAttribute('data-phase', 'lost')
  await page.keyboard.up('asdfghjk'[Math.abs(wrong - lane) > 3 ? wrong : 0])
  await echo.getByRole('button', { name: 'Try again' }).click()
  await expect(echo).toHaveAttribute('data-phase', 'listen')
})

test('guess the instrument, and a surprise in the Studio', async ({ page }) => {
  await page.goto('/orchestra')
  const game = page.getByTestId('guess')
  await game.getByRole('button', { name: 'Play the first one' }).click()
  await game.locator('button[aria-disabled]').first().click()
  await expect(game.getByRole('status')).not.toHaveText('')
  await game.getByRole('button', { name: /Next one|Start again/ }).click()
  await expect(game.getByRole('status')).toHaveText('')
  await page.goto('/studio')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Surprise me' }).click()
  await expect(page.getByTestId('twist-says')).toBeVisible()
  await expect(page.getByLabel('Composition')).not.toHaveValue('aurora-etude')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
})
