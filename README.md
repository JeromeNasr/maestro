# MAESTRO — Conduct Your Own Orchestra

Conduct a virtual orchestra with your hands. Your **right hand** sets the tempo (beat patterns in 2/4, 3/4 and 4/4), your **left hand** shapes the dynamics (pp → ff), and a recorded orchestra — strings, woodwinds, brass and percussion played from free (CC0) instrument recordings — follows you through original pieces and real classics (Beethoven, Mozart, Vivaldi, Bach). It runs entirely in your browser: **no backend, no account, no API keys, and camera frames never leave your machine.**

## Install and run (Linux)

Requirements: Git and Node.js **22.22.2 or newer** (`node -v`). If your distribution's Node is older, use [nvm](https://github.com/nvm-sh/nvm): `nvm install` (an `.nvmrc` is provided).

```bash
git clone <repository-url> maestro
cd maestro
```

```bash
npm ci
```

```bash
npm run dev
```

Open <http://localhost:5173>, choose **Studio**, then:

1. **Enable camera** (the browser asks; nothing is requested before this) and, once, **Calibrate** — it verifies which hand is which against the mirrored preview and learns your range.
2. **Start** (a click is required by browsers to start audio).
3. Conduct. Right hand: down-left-right-up in 4/4 (down-right-up in 3/4, down-up in 2/4). Left hand: higher = louder.
4. Both hands raised and held still pauses/resumes; both lowered and held still stops. **Space** pauses, **Esc** stops, always.

No camera? **Virtual conductor** (synthetic hands, clearly labelled) drives the same recogniser so you can hear tempo and dynamics follow.

`npm ci` installs the exact versions in `package-lock.json` and, via `postinstall`, copies the MediaPipe WASM runtime into `public/` (the hand model is committed in the repo, so nothing else is downloaded).

## What's in it
- **Studio** — the orchestra drawn as seats around your podium, lighting up as each desk plays; a scrolling score; camera with hand overlay; live tempo, beat and dynamics; a mixer with real output meters; concert view (fullscreen); **Encore**, which replays your performance as you conducted it; a poster drawn from what you did; practice goals; a game in which the score makes wishes (faster, softer, back in tempo) and you have to get the orchestra there; a step-by-step guide for the first performance; twists on any piece (upside down, backwards, minor for major, swing, everyone on tuba); an air instrument and air drums played with your hands, with a loop recorder that is kept between visits, your own tune arranged for the whole orchestra to conduct, a second instrument for the left hand and an echo game; guess the instrument; tuning before and applause after; tap-to-conduct without a camera; an experimental baton tracker.
- **Library** — five classics (Beethoven 5/I, two movements of Eine kleine Nachtmusik, Spring/I, Brandenburg 1/I) with their sources and licences, three original pieces, and your own MIDI files.
- **Academy** — 14 lessons with quizzes, a tap-tempo exercise, camera exercises judged by the real recogniser, and an inner-pulse test. Progress counts only what you did.
- **Orchestra** — click any desk to hear the recorded instrument and its range.
- **Analytics** — saved sessions with every figure marked *measured*, *estimate* or *unavailable*; export as JSON.

## Commands
| Command | Purpose |
|---|---|
| `npm run dev` / `npm run preview` | dev server (5173) / serve the production build (4173) |
| `npm run verify` | typecheck + lint + unit tests + production build |
| `npm test` | Vitest (842 tests) |
| `npm run test:e2e` | Playwright in Chromium (first time: `npx playwright install chromium`) |
| `npm run generate:midi` | regenerate the original compositions' `.mid` files |

## Privacy and network
Camera frames are processed locally (in a Web Worker) and never uploaded. The only network requests are the page's own files. A Content-Security-Policy and an egress guard in the worker block everything else — including MediaPipe's built-in usage-logging request, which shows up as one expected console message. If you host the production build, send the same CSP as a **response header** (see `vite.config.ts`) so it also covers the worker, and serve `index.html` for unknown paths (client-side routing).

## Documents
`CLAUDE.md` architecture & decisions · `TESTING.md` automated coverage and the **physical-testing checklist** · `LICENSES.md` every asset's licence.
