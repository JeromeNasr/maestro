/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

/**
 * Response headers for the dev and preview servers. A <meta> CSP does not cover Web Workers, but a header on the worker
 * script's response does, so the hand-detection worker is held to the same network allow-list as the page.
 * (When deploying, send the same header; see README.)
 */
const CSP = "connect-src 'self' blob: data: ws://localhost:* ws://127.0.0.1:* https://cdn.jsdelivr.net https://storage.googleapis.com"

/** Lists the built files (content-hashed, so safe to keep) in /precache.json; the service worker stores them on install so every page works offline after one visit. */
const precacheList = (): Plugin => ({
  name: 'maestro-precache-list',
  generateBundle(_o, bundle) {
    // Tone.js is only the fallback synth: not worth 340 kB of everybody's disk
    const isTone = (f: string) => {
      const c = bundle[f]
      return c.type === 'chunk' && c.moduleIds.some((m) => m.includes('/node_modules/tone/'))
    }
    const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !/detector\.worker/.test(f) && !isTone(f)).map((f) => `/${f}`)
    this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) })
  },
})

export default defineConfig({
  plugins: [react(), precacheList()],
  server: { headers: { 'Content-Security-Policy': CSP } },
  preview: { headers: { 'Content-Security-Policy': CSP } },
  worker: { format: 'iife' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    testTimeout: 20_000, // the tests judge results, not speed: the longest take 1.5 s, on a weak laptop several times that
  },
})
