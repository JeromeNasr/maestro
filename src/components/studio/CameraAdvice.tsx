import { useEffect, useState } from 'react'
import { FramingCoach, meanLuma } from '@/vision/coach'
import type { VisionSession } from '@/vision/visionSession'

/** Says what is wrong with the picture, if anything. Looks at 16×12 pixels every two seconds and at the hands the tracker already found. */
export function CameraAdvice({ vision, video }: { vision: VisionSession; video: React.RefObject<HTMLVideoElement> }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    const coach = new FramingCoach()
    const c = document.createElement('canvas')
    c.width = 16
    c.height = 12
    const ctx = c.getContext('2d', { willReadFrequently: true })
    const off = vision.onFrame((f) => (f ? coach.add(f) : coach.reset()))
    const t = setInterval(() => {
      const v = video.current
      if (ctx && v && v.readyState >= 2) {
        ctx.drawImage(v, 0, 0, 16, 12)
        coach.brightness(meanLuma(ctx.getImageData(0, 0, 16, 12).data))
      }
      setText(coach.advice)
    }, 2000)
    return () => {
      clearInterval(t)
      off()
    }
  }, [vision, video])
  return <p role="status" data-testid="camera-advice" className={text ? 'px-4 pb-3 text-sm font-medium text-gold-soft' : 'sr-only'}>{text}</p>
}
