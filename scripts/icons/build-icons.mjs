// Renders public/favicon.svg's "M" mark into the PNG icons the web-app manifest needs. Run: node scripts/icons/build-icons.mjs
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'

const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0b0a09"/><g transform="translate(16 16) scale(.72) translate(-16 -16)"><path d="M7 24 L12 8 L16 18 L20 8 L25 24" fill="none" stroke="#c4a35a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`
const browser = await chromium.launch()
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0">${svg(size)}</body>`)
  await writeFile(new URL(`../../public/icon-${size}.png`, import.meta.url), await page.screenshot({ type: 'png' }))
  await page.close()
}
await browser.close()
