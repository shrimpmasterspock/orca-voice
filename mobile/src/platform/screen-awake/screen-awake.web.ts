/** Holds the screen on until the returned release runs; a refusal leaves the phone's own timeout. */
export function holdScreenAwake(): () => void {
  const held = navigator.wakeLock?.request('screen').catch(() => null)
  return () => void held?.then((lock) => lock?.release()).catch(() => {})
}
