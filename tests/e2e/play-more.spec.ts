import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// As a newcomer: nothing stored, few controls.
test.use({ storageState: { cookies: [], origins: [] } })

test('a melody from the air becomes a piece for the whole orchestra, and it plays', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Conduct your own tune/ }).click()
  const loop = page.getByTestId('loop')
  await expect(loop).toBeInViewport()
  await loop.getByRole('button', { name: 'Record a layer' }).click()
  await expect(loop).toHaveAttribute('data-rec', 'on', { timeout: 30_000 })
  for (const k of ['a', 's', 'd', 'g', 'd']) {
    await page.keyboard.down(k)
    await page.waitForTimeout(600)
    await page.keyboard.up(k)
  }
  await loop.getByRole('button', { name: 'Give it to the orchestra' }).click({ timeout: 20_000 })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My melody')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled({ timeout: 90_000 })
  await expect.poll(() => page.getByTestId('position').getAttribute('data-bar'), { timeout: 20_000 }).toBe('4')
  await expect(page.getByRole('region', { name: 'Right now' })).toContainText('92')
})

test('the short Studio: accessible, and Beethoven arrives upside down from the home page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Turn Beethoven over/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Symphony No. 5')
  await expect(page.getByTestId('twist-says')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled({ timeout: 20_000 })
  await expect(page.getByRole('slider')).toHaveCount(0)
  const r = await new AxeBuilder({ page }).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await page.getByRole('button', { name: 'More controls' }).click()
  await expect(page.getByRole('slider', { name: 'Brass volume' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Fewer controls' })).toBeVisible()
})
