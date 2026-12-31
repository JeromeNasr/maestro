# MAESTRO — testing

## 1. Automated coverage

| Command | What it runs |
|---|---|
| `npm test` | Vitest, 85 files / 958 tests: gesture engine (stroke segmenter, pattern tracker 2/4·3/4·4/4, tempo estimator, dynamics, cues, tracking loss/recovery, false gestures) on synthetic landmark trajectories; MIDI parsing, section mapping, sequencer scheduling and tempo glide, mixer mute/solo, dynamics, audio lifecycle; session recorder, analytics, Academy progress; camera errors/cleanup; Studio UI. |
| `npm run test:e2e` | Playwright (Chromium, fake capture device): 60 tests in the `fake-camera` project — pages, navigation, camera permission flow, calibration, Studio, audio init, demo playback, tempo affects scheduled events, dynamics change level, mute/solo, stop releases AudioContexts, sessions saved, analytics real, axe accessibility, privacy (no external requests), UI frame-rate guard, every page at 320 and 390 px with every fold open (`layout.spec.ts`). |
| `MAESTRO_FAKE_HAND_VIDEO=<y4m> npm run test:e2e` | Optional extra project: real MediaPipe detection on a hand video through the worker. The hand video is not committed (see `LICENSES.md`). |
| `npm run verify` | typecheck + lint + unit tests + production build. |

What automated tests **cannot** show: that gesture thresholds suit real hands, real-camera lighting/latency, real handedness labels, or how the audio sounds on your speakers. Everything below needs a person with a webcam.

## 2. Physical webcam checklist (nothing here has been verified on a physical camera)

Use Chromium or Chrome, `npm run build && npm run preview`, open http://localhost:4173. Good light, hands visible, plain background.

1. **Permission only on click.** Load the Studio: no permission prompt appears. Click *Enable camera* → prompt appears. Deny it → a clear message and a working *Retry*. Allow it.
2. **Camera light/release.** Leave the Studio (or press Stop camera): the camera light turns off.
3. **Preview is mirrored.** Raise your right hand; it appears on the right of the preview (like a mirror).
4. **Calibration / handedness.** Run calibration as prompted (raise the hand asked for). Outcome should say whether labels were swapped; confirm the skeleton colours/labels match the hand you raise. If it is wrong, set handedness manually in settings.
5. **Landmarks.** 21 points per hand, both hands tracked, skeleton follows without large lag. Note FPS, delegate (GPU/CPU) and worker/main-thread in the diagnostics. Dev server uses main thread; preview/production uses the worker.
6. **Tracking loss.** Drop your hands out of frame: status shows lost; music holds tempo and does not crash. Re-enter: tracking recovers.
7. **Conducting, 4/4.** Pick *Aurora Étude*, start (Start gesture or button). Beat with the right hand (down, left, right, up). The beat indicator should follow your strokes. Try ~60, ~90, ~120 BPM.
8. **3/4 and 2/4.** *Evening Minuet* (down, right, up) and *Parade March* (down, up).
9. **Tempo following.** Speed up/slow down gradually: playback follows after ~3–5 beats, smoothly, with no jumps in position and unchanged pitch.
10. **Random waving.** Wave erratically: tempo should barely move.
11. **Dynamics.** Make the beat bigger/smaller (or raise/lower the dynamics hand): level and brightness change; crescendo/diminuendo are smooth.
12. **Cues.** Hold both hands still with the stop/pause pose for the configured time: transport pauses/stops. Quick incidental poses during conducting must not trigger. Space pauses, Esc stops.
13. **Tab hidden.** Switch tabs and return: no stuck notes or runaway tempo.
14. **Tuning panel.** Adjust sensitivity/thresholds if beats are missed or spurious; note the values that work.
15. **Mixer.** Mute/solo sections; volumes respond; meters move.
16. **Sessions.** After a conducting session ≥5 s, Analytics lists it with measured vs estimate vs unavailable metrics; sessions with no tracked hands show unavailable, not "perfect".
17. **Privacy.** In DevTools → Network, no request leaves localhost; a CSP console message about `odml.pa.googleapis.com` (blocked MediaPipe telemetry) is expected.
18. **Audio.** Check loudness at master max (no clipping), instrument distinctness, no clicks on start/pause/stop.

Please record: browser/version, GPU/CPU delegate, FPS, handedness result, and any missed or false beats with your approximate BPM.

## 4. Finger mixer and slowing down — what to check with a real camera
* Left hand, thumb tucked across the palm, 1–4 fingers, hold still ~0.7 s: does the status line say "Hold… Brass 40%" and then "In your hand: Brass"? If fingers are miscounted, tune `mixer.extendedRatio` (higher = stricter); if the thumb pose is never recognised, raise `mixer.thumbTuckedMax`.
* Does a relaxed open left hand during normal dynamics conducting ever grab a section by accident? (It should not.)
* Conduct at ~110 BPM, then slow sharply to ~50: the music should follow within ~6–8 beats. Then slow gradually, and speed up again.

## 5. Recorded orchestra and real pieces
Automated (all synthetic or fake-device — none of this is a physical-webcam result):
* `src/vision/handIdentity.test.ts`: right-only, left-only, both hands, MediaPipe-style inverted labels, 25–50 % label flicker, crossing hands with unreliable labels, short loss and return, edge exit/return, third hand, wrong default mapping (online learning), end-to-end conducting through the real pipeline.
* `src/gesture/gestureEngine.test.ts`: small-gesture adoption, tremor floor, false-positive guard.
* `src/audio/sampledBackend.test.ts`, `sampleBank.test.ts`, `instruments.test.ts`, `orchestraBackend.test.ts`: routing, re-pitching maths, loop parameters, voice release/cancel, load progress, fallback.
* `src/library/classics.test.ts`: every shipped classic parses, matches its provenance record, opens with the right notes (Beethoven G-G-G-E♭, Brandenburg horn fanfare, Spring theme, Nachtmusik figure), stays within each instrument's range, and follows tempo changes without changing pitch.
* `tests/e2e/audio.spec.ts`, `audio-perf.spec.ts`: real Chromium Web Audio — samples load (not the fallback), only same-origin audio requests, output peak ≤ 0.99 at maximum master/fortissimo, timpani audible, measured frame pacing and long tasks for samples vs synth.

Still needs a physical webcam (see section 2): right-hand identification with a real MediaPipe model (labels are taken as the model reports them: is that right on your browser?), crossing hands, lighting changes, small-gesture adoption, a baton in the hand, and the real feel of latency.
Still needs ears: the instrument balance, the quality of the sustain loops, timpani tuning (derived by analysis, not by listening), the horn's register gap.

## 6. Baton mode — what to check with a real camera
* Put a vivid marker (not skin-coloured) on the tip, enable Baton, pick it in the preview: is the "tip found" confidence steady? Does "Show what it sees" paint ONLY the marker (not a shirt, a plant, your hand)?
* Conduct 4/4: do the beats match those from your hand? Does it help or hurt when the marker turns away or is hidden by your fist (it should fall back to the hand without a tempo jump)?
* Try a lamp on/off and a window: does the match percentage stay small and the tip stay found? If not, adjust tolerance or choose a different marker.

## Lite mode and motion (manual checks; none done on real weak hardware)
- Footer → Performance → Lite: the paper texture, blur and drifting notes disappear; Studio camera drops to 320×240.
- OS "reduce motion" on: no hero animation or goal burst.
- Academy → pass a quiz: "Bravo!" burst. Academy → Tempo lesson: metronome swings; Click makes sound. Orchestra → "Do, Re, Mi…": keys (or A S D F G H J K) sound the scale, La = 440 Hz.

## Features added late (manual checks on real hardware still needed)
- Two cameras: Studio → Camera → pick the other one; it should restart on it. Unplug the remembered one and Enable camera: it should use the default.
- Tracking felt wrong: Visual feedback → "Save a trace", open the JSON: palm positions only. Send it along with what you did.
- Expressive playback: toggle it in Playback and listen to a classic, at the end of phrases and on beat 1. If it sounds worse to you, untick it and tell us.
- Own MIDI: Library → "Conduct your own MIDI file" with a few different files (solo piano, a full score, a 6/8 piece, one with a slow introduction, one saved by MuseScore). Are the instruments right? Does the music go at the speed of your hand in every part?
- No camera: press T to the beat of the music; ↑/↓ for loudness.
- Install: in Chrome, the address-bar install icon; then go offline and open the app.
- Stage: while music plays, only desks that are sounding light up; mute a family and its desks go dark.
- Encore: perform for a while with clear speed changes, press Stop, then "Encore". It should speed up and slow down where you did.
- Poster: "Save as a poster" after a performance and on Analytics; compare its shape with the tempo chart.
- Concert view: fullscreen stage; Space and the bottom bar still work; one Esc stops the music and leaves the view.
- Inner pulse (bottom of the Academy): deliberately speed up in the silence; the result should say so.
- First steps guide: with a real camera each step should tick by itself; note any that does not.
- Camera advice: try a dark room, sitting very close, and standing far away.
- Play a game: get the orchestra to each wish; is the time fair with real hands?
- Air page: does an open hand sound and a fist rest every time? Do the drums feel late? Try Ode to Joy.
- Your own tune: record a melody on the Air page, press "Give it to the orchestra" and conduct it. Do the chords fit? Is the last chorus too loud?
- Air loop: record three layers with real hands; is the rhythm right with "Tidy up my rhythm" on and off? Try the slide, the left-hand instrument and Echo.
- Twists: listen to Beethoven upside down and Mozart in minor. Let a short piece end and judge the applause by ear.
- On a weak laptop: compare Auto, Full and Lite at the bottom of the Studio.
