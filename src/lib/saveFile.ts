/** Offer a file to the person at the keyboard. Nothing is sent anywhere. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
/** A trace as a file named after the moment it was saved. */
export const saveTrace = (file: { savedAt: string }, name: string) =>
  saveFile(new Blob([JSON.stringify(file)], { type: 'application/json' }), `${name}-${file.savedAt.slice(0, 19).replace(/[:T]/g, '-')}.json`)
