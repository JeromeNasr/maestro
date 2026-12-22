import { isLite } from '@/lib/perf'
import { chosenCamera, listCameras, type CameraOption } from '@/vision/cameraChoice'
import { useEffect, useRef, useState } from 'react'
import { StatusTag } from '@/components/ui/StatusTag'
import { gestureSettings } from '@/config/settings'
import { useStore } from '@/lib/store'
import { drawHands, type OverlayContext } from '@/vision/overlay'
import { predictFrame } from '@/vision/overlayMotion'
import { drawBaton } from '@/vision/batonOverlay'
import type { HandFrame } from '@/vision/types'
import type { ConductingSession } from '@/conducting/conductingSession'
import { CameraAdvice } from './CameraAdvice'
import { CalibrationPanel } from './CalibrationPanel'
import { TrackingStatus } from './TrackingStatus'
import { useVision } from './useConductingSession'

const CAMERA_BUSY = ['requesting-permission', 'loading-model', 'running', 'paused']

export function CameraPanel({ conducting }: { conducting: ConductingSession }) {
  const session = conducting.vision
  const snap = useVision(conducting, (v) => ({
    source: v.source, status: v.status, error: v.error, videoSize: v.videoSize, calibration: v.calibration, calibrated: v.handedness.origin === 'calibration',
    nobody: !v.left.confidence && !v.right.confidence && v.left.status === 'lost' && v.right.status === 'lost',
  }))
  const cfg = useStore(gestureSettings)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const batonStatus = useStore(session.baton.store)
  const showMaskRef = useRef(false)
  useEffect(() => {
    showMaskRef.current = batonStatus.showMask
  }, [batonStatus.showMask])

  // Hand the <video> to the session (it owns the stream) and subscribe the canvas to per-frame results.
  useEffect(() => {
    session.attachVideo(videoRef.current)
    // Detections arrive 10–30 times a second; the overlay is redrawn every display frame at the pose the hands have most
    // likely reached by now (see overlayMotion.ts), which makes fast hands look smooth and removes the visible lag.
    let prev: HandFrame | null = null
    let cur: HandFrame | null = null
    let raf = 0
    const paint = () => {
      const c = canvasRef.current
      const ctx = c?.getContext('2d')
      if (c && ctx) {
        drawHands(ctx as unknown as OverlayContext, cur ? predictFrame(prev, cur, performance.now()) : null, c.width, c.height)
        drawBaton(ctx, c.width, c.height, cur, session.baton, showMaskRef.current)
      }
    }
    let last = 0
    const loop = (now: number) => {
      raf = 0
      if (!cur) return // no camera: nothing to redraw until the next frame arrives
      if (!isLite() || now - last > 48) {
        last = now
        paint()
      }
      raf = requestAnimationFrame(loop)
    }
    const unsub = session.onFrame((frame) => {
      prev = frame ? cur : null
      cur = frame
      if (!frame) paint()
      else if (!raf) raf = requestAnimationFrame(loop)
    })
    return () => {
      cancelAnimationFrame(raf)
      unsub()
      session.attachVideo(null)
    }
  }, [session])

  const size = snap.videoSize ?? { width: 640, height: 480 }
  useEffect(() => {
    const c = canvasRef.current
    if (c && (c.width !== size.width || c.height !== size.height)) {
      c.width = size.width
      c.height = size.height
    }
  }, [size.width, size.height])

  const status = snap.status
  const isCamera = snap.source === 'camera'
  const isDemo = snap.source === 'demo' && status === 'running'
  const cameraBusy = CAMERA_BUSY.includes(status) && isCamera
  const running = status === 'running' && isCamera
  const calActive = snap.calibration.step !== 'idle'

  return (
    <section className="panel cam-panel overflow-hidden" data-live={running || isDemo ? '' : undefined} aria-labelledby="cam-h">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 id="cam-h" className="panel-title">Camera &amp; hand tracking</h2>
        {isDemo ? <StatusTag kind="demo">Synthetic hands</StatusTag> : running ? <StatusTag kind="measured">Live camera</StatusTag> : <StatusTag kind="neutral">Camera off</StatusTag>}
      </header>

      <div className="cam-view relative bg-ink-950" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
        {/* Mirrored preview. The overlay canvas is NOT mirrored: landmarks are already in display (mirrored) space. */}
        <video ref={videoRef} muted playsInline aria-label="Camera preview" className={`absolute inset-0 h-full w-full -scale-x-100 object-fill ${isCamera && (status === 'running' || status === 'paused') ? '' : 'invisible'}`} />
        <canvas
          ref={canvasRef} width={size.width} height={size.height} aria-hidden="true"
          className={`absolute inset-0 h-full w-full ${batonStatus.picking ? 'cursor-crosshair ring-2 ring-inset ring-gold' : ''}`}
          onClick={(e) => {
            if (!batonStatus.picking || !videoRef.current) return
            const r = e.currentTarget.getBoundingClientRect()
            session.baton.pickAt(videoRef.current, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
          }}
        />

        {isDemo && (
          <p className="absolute left-3 top-3 text-sm text-bronze-soft">
            Synthetic hands, not from a camera
          </p>
        )}

        {status === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="font-display text-2xl font-bold">Camera is off</p>
            <p className="max-w-sm text-sm text-ivory-dim">
              It is asked for only when you press Enable camera. The video is read in your browser and never uploaded.
            </p>
          </div>
        )}
        {(status === 'requesting-permission' || status === 'loading-model') && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink-950 p-6 text-center">
            <p className="font-display text-2xl font-bold">{status === 'requesting-permission' ? 'Waiting for camera permission…' : 'Loading hand-tracking model…'}</p>
            <p className="max-w-sm text-sm text-ivory-dim">
              {status === 'requesting-permission' ? 'Your browser should be asking you to allow camera access.' : 'First load can take a few seconds. Processing stays on this device.'}
            </p>
          </div>
        )}
        {status === 'error' && snap.error && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ink-950 p-6 text-center">
            <p className="font-display text-2xl font-bold">{snap.error.title}</p>
            <p className="max-w-md text-sm leading-relaxed text-ivory-dim">{snap.error.message}</p>
          </div>
        )}
        {running && snap.nobody && !calActive && (
          <p role="status" className="absolute inset-x-0 bottom-3 text-center text-sm font-medium">No hands detected. Raise them into view.</p>
        )}

        <CalibrationPanel state={snap.calibration} onCancel={() => session.cancelCalibration()} onRetry={() => session.startCalibration()} />
      </div>

      <TrackingStatus session={conducting} />
      {running && !calActive && <CameraAdvice vision={session} video={videoRef} />}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
        {cameraBusy || status === 'error' && isCamera ? (
          <button className="btn btn-ghost" onClick={() => session.stop()}>{status === 'error' ? 'Dismiss' : 'Stop camera'}</button>
        ) : null}
        {!cameraBusy && (
          <button className="btn btn-gold" disabled={isDemo || status === 'requesting-permission'} onClick={() => void session.startCamera()}>
            {status === 'error' ? 'Try again' : 'Enable camera'}
          </button>
        )}
        <button
          className="btn btn-ghost"
          disabled={!running}
          title={running ? undefined : 'Calibration needs the live camera'}
          onClick={() => (calActive ? session.cancelCalibration() : session.startCalibration())}
        >
          {calActive ? 'Cancel calibration' : 'Calibrate'}
        </button>
        {snap.calibrated && !calActive && (
          <button className="btn btn-ghost" onClick={() => session.clearCalibration()} title="Forget the saved left/right validation and hand ranges">
            Clear calibration
          </button>
        )}
        {isDemo ? (
          <button className="btn btn-ghost" onClick={() => session.stop()}>Stop demo</button>
        ) : (
          <button className="btn btn-ghost" disabled={cameraBusy} title={cameraBusy ? 'Stop the camera to use the virtual conductor' : 'A simulated conductor drives the music — no camera needed'} onClick={() => conducting.startDemo()}>
            Virtual conductor
          </button>
        )}
      </div>
      <details className="px-4 pb-4 text-sm">
        <summary className="text-ivory-dim hover:text-ivory">Camera settings</summary>
        <div className="mt-3 space-y-3">
        <CameraPicker disabled={isDemo || status === 'requesting-permission' || status === 'loading-model'} active={isCamera && (status === 'running' || status === 'paused')} restart={() => { session.stop(); void session.startCamera() }} />
        <label className="flex items-center gap-3 text-ivory-dim">
          Sensitivity
          <input
            type="range" min={0.5} max={1.5} step={0.05} value={cfg.tracking.sensitivity}
            onChange={(e) => gestureSettings.set((c) => ({ ...c, tracking: { ...c.tracking, sensitivity: Number(e.target.value) } }))}
            aria-label="Tracking sensitivity" aria-valuetext={`${cfg.tracking.sensitivity.toFixed(2)}× — detection threshold ${Math.round((cfg.tracking.minDetectionConfidence / cfg.tracking.sensitivity) * 100)}%`}
            className="min-w-0 flex-1"
          />
          <span className="w-9 tabular-nums text-ivory-dim">{cfg.tracking.sensitivity.toFixed(2)}×</span>
        </label>
        <label className="flex flex-wrap items-center gap-2 text-ivory-dim">
          Left/right labels
          <select
            value={cfg.tracking.handednessMode}
            onChange={(e) => gestureSettings.set((c) => ({ ...c, tracking: { ...c.tracking, handednessMode: e.target.value as typeof c.tracking.handednessMode } }))}
            className="field min-w-0 px-2 py-1"
          >
            <option value="auto">Auto (verify by calibration)</option>
            <option value="as-reported">Force: as reported</option>
            <option value="swapped">Force: swapped</option>
          </select>
        </label>
        </div>
      </details>
    </section>
  )
}

/** Which camera to use. The list fills in (with names) once the browser has allowed the camera; changing it restarts a running camera. */
function CameraPicker({ disabled, active, restart }: { disabled: boolean; active: boolean; restart: () => void }) {
  const chosen = useStore(chosenCamera)
  const [options, setOptions] = useState<CameraOption[]>([])
  useEffect(() => {
    let alive = true
    const refresh = () => void listCameras().then((o) => alive && setOptions(o))
    refresh()
    const md = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
    md?.addEventListener?.('devicechange', refresh)
    return () => {
      alive = false
      md?.removeEventListener?.('devicechange', refresh)
    }
  }, [active]) // names appear after permission, i.e. when the camera becomes active
  if (options.length < 2 && !chosen) return null // nothing to choose between
  return (
    <label className="flex flex-wrap items-center gap-2 text-ivory-dim">
      Camera
      <select
        value={options.some((o) => o.deviceId === chosen) ? chosen : ''} disabled={disabled}
        onChange={(e) => { chosenCamera.set(e.target.value); if (active) restart() }}
        className="max-w-[12rem] field min-w-0 px-2 py-1"
      >
        <option value="">Default</option>
        {options.map((o) => <option key={o.deviceId} value={o.deviceId}>{o.label}</option>)}
      </select>
    </label>
  )
}
