import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import { resetGestureSettings } from '@/config/settings'
import { calibrationStore } from '@/vision/calibration'

// The first test of a page also loads the page; on a busy computer that takes longer than the usual second.
configure({ asyncUtilTimeout: 8000 })

afterEach(() => {
  cleanup()
  localStorage.clear()
  resetGestureSettings()
  calibrationStore.set(null)
})
