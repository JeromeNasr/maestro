import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'allow' })

test('after one visit the app opens offline, including pages that were never visited', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // wait until the service worker controls the page and has stored the app
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) await new Promise<void>((r) => navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true }))
  })
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('maestro-app-v2')).keys()).length), { timeout: 20_000 }).toBeGreaterThan(5)
  await context.setOffline(true)
  await page.goto('/orchestra') // never visited online
  await expect(page.getByRole('heading', { level: 1, name: /who is in the orchestra/i })).toBeVisible()
  await page.goto('/academy')
  await expect(page.getByRole('heading', { level: 1, name: /learn the language/i })).toBeVisible()
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).ok)
  expect(manifest).toBe(true)
})
