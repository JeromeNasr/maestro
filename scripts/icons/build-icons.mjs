// Renders public/favicon.svg into the PNG icons the web-app manifest needs. Run: node scripts/icons/build-icons.mjs
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'

const mark = (await readFile(new URL('../../public/favicon.svg', import.meta.url), 'utf8')).replace(' rx="7"', '') // full bleed: the system masks the corners
const svg = (size) => mark.replace('<svg ', `<svg width="${size}" height="${size}" `)
const browser = await chromium.launch()
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0">${svg(size)}</body>`)
  await writeFile(new URL(`../../public/icon-${size}.png`, import.meta.url), await page.screenshot({ type: 'png' }))
  await page.close()
}
await browser.close()
