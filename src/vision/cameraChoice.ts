import { createPersistentStore } from '@/lib/store'

/** The camera the user picked (a deviceId), or '' for the browser's default. Remembered between visits. */
export const chosenCamera = createPersistentStore<string>('maestro.camera.v1', '', (raw) => (typeof raw === 'string' ? raw : ''))

export interface CameraOption { deviceId: string; label: string }

/**
 * The video inputs the browser knows about. Labels are empty until camera permission has been granted once, so unnamed ones are
 * numbered ("Camera 2"). Never asks for permission itself.
 */
export async function listCameras(md: Pick<MediaDevices, 'enumerateDevices'> | undefined = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices): Promise<CameraOption[]> {
  if (!md?.enumerateDevices) return []
  try {
    const all = await md.enumerateDevices()
    return all
      .filter((d) => d.kind === 'videoinput' && d.deviceId)
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }))
  } catch {
    return []
  }
}
