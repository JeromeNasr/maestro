/** Text set as a crescendo: the letters widen and gain weight from pianissimo to fortissimo. Read out as ordinary text. */
export function Crescendo({ text, from = 0, to = 1 }: { text: string; from?: number; to?: number }) {
  const n = text.length
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((word, w, all) => {
          const start = all.slice(0, w).join(' ').length + (w ? 1 : 0)
          return (
            <span key={w}>
              <span className="inline-block whitespace-nowrap">
                {[...word].map((ch, i) => <span key={i} className="cresc" style={{ ['--g' as string]: (from + ((to - from) * (start + i)) / Math.max(1, n - 1)).toFixed(3) }}>{ch}</span>)}
              </span>
              {w < all.length - 1 && ' '}
            </span>
          )
        })}
      </span>
    </>
  )
}
