import { useEffect, useState } from 'react'
import { OrchestraBackend } from '@/audio/orchestraBackend'
import type { AudioSnapshot } from '@/audio/engine'
import type { MixerState } from '@/audio/mixer'
import type { Score } from '@/audio/score'
import { ConductingSession, type StudioSnapshot } from '@/conducting/conductingSession'
import type { GestureSnapshot } from '@/gesture/types'
import { useSelect } from '@/lib/store'
import { SECTIONS } from '@/orchestra/sections'
import { createMediaPipeDetector } from '@/vision/mediapipeDetector'
import type { VisionSnapshot } from '@/vision/visionSession'

/**
 * Creates the ConductingSession once per Studio mount and activates it; on unmount `deactivate()` releases the
 * camera, detector, audio graph, timers and listeners. Creating the session touches neither camera nor audio.
 */
export function useConductingSession(): ConductingSession {
  const [session] = useState(() => new ConductingSession({ createDetector: createMediaPipeDetector, createBackend: () => new OrchestraBackend() }))
  useEffect(() => {
    session.activate()
    return () => session.deactivate()
  }, [session])
  return session
}

// Each takes a selector: a panel names the values it shows and is redrawn only when one of them changes.
export const useStudio = <S,>(s: ConductingSession, pick: (x: StudioSnapshot) => S): S => useSelect(s.store, pick)
export const useAudio = <S,>(s: ConductingSession, pick: (x: AudioSnapshot) => S): S => useSelect(s.audioStore, pick)
export const useGesture = <S,>(s: ConductingSession, pick: (x: GestureSnapshot) => S): S => useSelect(s.gesture.store, pick)
export const useVision = <S,>(s: ConductingSession, pick: (x: VisionSnapshot) => S): S => useSelect(s.vision.store, pick)
export const useMix = <S,>(s: ConductingSession, pick: (x: MixerState) => S): S => useSelect(s.mixer.store, pick)

/** The score on the stands, with its twist; null while another piece is loading. */
export function useScore(s: ConductingSession): Score | null {
  const seq = useStudio(s, (x) => (x.load === 'ready' ? x.scoreSeq : 0))
  return seq ? s.loadedScore : null
}

/** What the left hand's fingers are doing to the mix, in words ('' = nothing). */
export function useFingerMixer(session: ConductingSession): string {
  return useGesture(session, (g) => {
    const h = g.mixer
    const label = (id: string) => SECTIONS.find((s) => s.id === id)!.label
    if (h.section && !h.following) return `In your hand: ${label(h.section)}. Now raise or lower it`
    if (h.section) return `In your hand: ${label(h.section)}, ${Math.round(h.volume * 100)}%${h.volume < 0.03 ? ' (off)' : ''}`
    if (h.candidate) return `Hold still for the ${label(h.candidate).toLowerCase()}…`
    if (h.fingers === null || !g.leftPresent) return ''
    return h.fingers === 0 ? 'A fist' : `${h.fingers} finger${h.fingers === 1 ? '' : 's'} shown${h.fingers > 4 ? '' : ', hold still'}`
  })
}
