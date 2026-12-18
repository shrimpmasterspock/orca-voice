import * as Speech from 'expo-speech'
import { safeCut } from '../../../../src/shared/speech/read-aloud/spoken-segments'

// Android refuses an utterance past maxSpeechInputLength, so long text is queued as pieces cut at a line or word break.
export function readAloudPieces(text: string, max: number): string[] {
  const pieces: string[] = []
  let rest = text.trim()
  while (rest.length > max) {
    const lineBreak = rest.lastIndexOf('\n', max)
    const wordBreak = rest.lastIndexOf(' ', max)
    const cut = lineBreak > 0 ? lineBreak : wordBreak > 0 ? wordBreak : safeCut(rest, max)
    pieces.push(rest.slice(0, cut))
    rest = rest.slice(cut).trim()
  }
  return rest ? [...pieces, rest] : pieces
}

// Replaced by every speak and stop, so a voice still starting up never says what was already stopped.
let turn: object | null = null

export async function speakOnDevice(text: string): Promise<boolean> {
  const mine = {}
  turn = mine
  // Android queues speech while its engine starts and stop() leaves that queue; this answers once it is ready.
  await Speech.getAvailableVoicesAsync().catch(() => [])
  if (turn !== mine) {
    return false
  }
  const pieces = readAloudPieces(text, Speech.maxSpeechInputLength)
  return new Promise((resolve) => {
    if (pieces.length === 0) {
      resolve(false)
      return
    }
    // Stopping ends the whole queue, so the first stop or error settles it.
    const settle = () => resolve(true)
    pieces.forEach((piece, index) => {
      Speech.speak(piece, {
        onDone: index === pieces.length - 1 ? settle : undefined,
        onStopped: settle,
        // A failed piece leaves later ones queued; stop them so the reply matches what plays.
        onError: () => {
          stopOnDevice()
          resolve(index > 0)
        }
      })
    })
  })
}

export function stopOnDevice(): void {
  turn = null
  void Speech.stop()
}
