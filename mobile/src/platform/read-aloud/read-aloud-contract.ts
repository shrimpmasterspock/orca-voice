/** The phone's voice as a reply's Read aloud button uses it. */
export type ReadAloudEngine = {
  available: boolean
  /** Inside a tap, before a voice that starts later without one; resolves once its silence has played. */
  unlock?: () => Promise<void>
  /** Resolves when the voice finishes, is stopped, or fails: false when none of it was heard. */
  speak: (text: string) => Promise<boolean>
  stop: () => void
}
