import { expect, test } from '@playwright/test'

test('first steps: ticks what really happens, can be hidden for good', async ({ page }) => {
  await page.goto('/studio')
  const guide = page.getByTestId('first-steps')
  await expect(guide).toContainText('Turn on your camera')
  await guide.getByRole('button', { name: 'Turn on the camera' }).click()
  await expect(guide).toContainText('hold up both hands', { timeout: 60_000 }) // the fake camera shows none, so it stays here
  await page.waitForTimeout(2500)
  await expect(guide).toContainText('hold up both hands')
  await guide.getByRole('button', { name: 'Hide this guide' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
  await expect(guide).toHaveCount(0)
})

test('the composer’s wishes: a wish is granted when the orchestra really gets there', async ({ page }) => {
  await page.goto('/studio')
  await page.getByRole('button', { name: 'Virtual conductor' }).click()
  await page.getByRole('checkbox', { name: /waves by itself/ }).uncheck()
  await page.getByRole('button', { name: 'Play a game' }).click()
  const wish = page.getByTestId('wish')
  await expect(wish).toBeVisible({ timeout: 60_000 })
  // answer each wish the way a conductor would, until one is granted
  await expect.poll(async () => {
    const t = (await wish.innerText()).toLowerCase()
    if (t.includes('più mosso')) await page.getByRole('slider', { name: /Virtual conductor tempo/ }).fill('115')
    else if (t.includes('meno mosso')) await page.getByRole('slider', { name: /Virtual conductor tempo/ }).fill('62')
    if (t.includes('forte')) await page.getByRole('slider', { name: /left hand height/ }).fill('0.9')
    else if (t.includes('piano')) await page.getByRole('slider', { name: /left hand height/ }).fill('0.1')
    return /[1-9]\d* points so far/.test(t)
  }, { timeout: 60_000 }).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('wish-result')).toContainText('not kept')
  await page.getByRole('button', { name: 'Close the game' }).click()
  await expect(page.getByRole('button', { name: 'Play a game' })).toBeVisible()
})
