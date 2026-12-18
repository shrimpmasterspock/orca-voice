import { expect, it, vi } from 'vitest'

const speech = vi.hoisted(() => {
  let ready!: () => void
  const spoken: string[] = []
  return {
    started: new Promise<void>((resolve) => (ready = resolve)),
    ready: () => ready(),
    spoken
  }
})
vi.mock('expo-speech', () => ({
  maxSpeechInputLength: 4000,
  getAvailableVoicesAsync: () => speech.started,
  speak: (text: string, options: { onDone?: () => void }) => {
    speech.spoken.push(text)
    options.onDone?.()
  },
  stop: async () => {}
}))

import { readAloudPieces, speakOnDevice, stopOnDevice } from './native-read-aloud-device'

it('says only the newest reply when Stop and replace land while the voice is starting', async () => {
  const stopped = speakOnDevice('Stopped.')
  stopOnDevice()
  const replaced = speakOnDevice('Replaced.')
  const newest = speakOnDevice('Newest.')
  speech.ready()
  await Promise.all([stopped, replaced, newest])
  expect(speech.spoken).toEqual(['Newest.'])
})

it('never cuts an emoji in half at the length limit', () => {
  expect(readAloudPieces('汉汉汉😀汉', 4)).toEqual(['汉汉汉', '😀汉'])
})
