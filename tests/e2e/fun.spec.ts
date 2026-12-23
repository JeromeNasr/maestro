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
