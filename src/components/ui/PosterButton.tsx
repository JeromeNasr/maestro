import { useState } from 'react'
import type { SessionRecord } from '@/analytics/types'

/** Makes a poster of one performance from its recorded data. The drawing code is fetched when it is first wanted. */
export function PosterButton({ record }: { record: SessionRecord }) {
  const [state, setState] = useState<'idle' | 'busy' | 'shared' | 'downloaded' | 'failed'>('idle')
  const make = async () => {
    setState('busy')
    try {
      const { sharePoster } = await import('@/analytics/poster')
      setState(await sharePoster(record))
    } catch {
      setState('failed')
    }
  }
  const text = { idle: '', busy: '', shared: 'Shared.', downloaded: 'Poster saved to your downloads.', failed: 'The poster was not made.' }[state]
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-ghost" disabled={state === 'busy'} onClick={() => void make()}>{state === 'busy' ? 'Drawing…' : 'Save as a poster'}</button>
      <span role="status" className="text-sm text-ivory-dim">{text}</span>
    </span>
  )
}
