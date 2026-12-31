import type { Page } from '@playwright/test'

/** Counts getUserMedia calls and keeps the streams so tests can verify the camera is released. */
export async function instrumentCamera(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __gum: number; __streams: MediaStream[] }
    w.__gum = 0
    w.__streams = []
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (c) => {
      w.__gum++
      const s = await orig(c)
      w.__streams.push(s)
      return s
    }
  })
}
export const gumCalls = (page: Page) => page.evaluate(() => (window as unknown as { __gum: number }).__gum)
export const trackStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { __streams: MediaStream[] }).__streams.flatMap((s) => s.getTracks().map((t) => t.readyState)))

/** Record every AudioContext the page creates, so tests can verify they are all closed again. */
export async function trackAudioContexts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __ctxs: AudioContext[]; AudioContext: typeof AudioContext }
    w.__ctxs = []
    const Orig = w.AudioContext
    w.AudioContext = class extends Orig {
      constructor(o?: AudioContextOptions) {
        super(o)
        w.__ctxs.push(this)
      }
    } as typeof AudioContext
  })
}
export const ctxStates = (page: Page) => page.evaluate(() => (window as unknown as { __ctxs: AudioContext[] }).__ctxs.map((c) => c.state))
