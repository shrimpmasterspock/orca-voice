import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import type { MobileDictationVoiceCallTurn } from '../../../dictation/mobile-dictation-host-context'
import type { ReadAloudEnd } from '../../../platform/read-aloud/read-aloud-turn'
import { createVoiceCallLoop } from './voice-call-loop'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function message(id: string, role: 'user' | 'assistant', text: string): NativeChatMessage {
  return { id, role, blocks: [{ type: 'text', text }], timestamp: null, source: 'transcript' }
}

const EARLIER = [message('u1', 'user', 'Hi'), message('a1', 'assistant', 'Earlier reply.')]

/** A phone whose mic and speaker record every overlap: the mic must never be open while a voice plays. */
function phone() {
  let turn: MobileDictationVoiceCallTurn | null = null
  let live = false
  let heardAt = 0
  let stopVoice: ((how: ReadAloudEnd) => void) | null = null
  const spoken: string[] = []
  const sent: string[] = []
  let overlaps = 0
  const closeMic = () => {
    live = false
    turn = null
  }
  const loop = createVoiceCallLoop({
    openMic: (next) => {
      overlaps += stopVoice ? 1 : 0
      turn = next
      live = true
      heardAt = 0
      return true
    },
    finishMic: () => {},
    cancelMic: closeMic,
    micLive: () => live,
    lastHeardAt: () => heardAt,
    unlockSpeaker: () => Promise.resolve(),
    speak: ({ text }) => {
      overlaps += live ? 1 : 0
      spoken.push(text)
      return new Promise((resolve) => {
        stopVoice = (how) => {
          stopVoice = null
          resolve(how)
        }
      })
    },
    stopSpeaking: () => stopVoice?.('stopped'),
    send: (text) => {
      sent.push(text)
      return Promise.resolve(true)
    },
    onSpeakFailed: () => {}
  })
  return {
    loop,
    spoken,
    sent,
    overlaps: () => overlaps,
    micOpen: () => live,
    /** The user talks, pauses, and the dictation hands over the words. */
    async say(text: string) {
      heardAt = Date.now()
      await vi.advanceTimersByTimeAsync(1700)
      const heard = turn
      closeMic()
      const taken = heard?.transcript(text)
      await vi.advanceTimersByTimeAsync(0)
      return taken
    },
    cancelMicFromComposer: closeMic,
    async voiceEnds(how: ReadAloudEnd = 'ended') {
      stopVoice?.(how)
      await vi.advanceTimersByTimeAsync(500)
    }
  }
}

async function callInProgress() {
  const p = phone()
  p.loop.updateChat({ messages: EARLIER, isWorking: false })
  p.loop.start()
  await vi.advanceTimersByTimeAsync(0)
  return p
}

it('goes round hands-free without the mic ever being open while a voice plays', async () => {
  const p = await callInProgress()
  const messages = [...EARLIER]
  for (const n of [2, 3]) {
    await p.say(`Question ${n}`)
    messages.push(message(`u${n}`, 'user', `Question ${n}`))
    p.loop.updateChat({ messages, isWorking: true })
    expect(p.micOpen()).toBe(false)
    messages.push(message(`a${n}`, 'assistant', `Answer ${n}.`))
    p.loop.updateChat({ messages, isWorking: false })
    await vi.advanceTimersByTimeAsync(1000)
    expect(p.loop.getState().phase).toBe('speaking')
    expect(p.micOpen()).toBe(false)
    await p.voiceEnds()
    expect(p.micOpen()).toBe(true)
  }
  expect(p.sent).toEqual(['Question 2', 'Question 3'])
  expect(p.spoken).toEqual(['Answer 2.', 'Answer 3.'])
  expect(p.overlaps()).toBe(0)
})

it('never speaks an earlier reply, even one still growing when the message was sent', async () => {
  const p = await callInProgress()
  await p.say('Next')
  p.loop.updateChat({ messages: EARLIER, isWorking: true })
  const grown = [EARLIER[0], message('a1', 'assistant', 'Earlier reply, now longer.')]
  p.loop.updateChat({ messages: grown, isWorking: false })
  await vi.advanceTimersByTimeAsync(5000)
  const landed = [...grown, message('u2', 'user', 'Next')]
  p.loop.updateChat({ messages: landed, isWorking: false })
  await vi.advanceTimersByTimeAsync(5000)
  expect(p.spoken).toEqual([])
  p.loop.updateChat({
    messages: [...landed, message('a2', 'assistant', 'New reply.')],
    isWorking: false
  })
  await vi.advanceTimersByTimeAsync(1000)
  expect(p.spoken).toEqual(['New reply.'])
})

it('leaves the mic closed when the call ends, or is muted, while a reply is on its way', async () => {
  for (const act of ['end', 'toggleMute'] as const) {
    const p = await callInProgress()
    await p.say('Next')
    p.loop.updateChat({
      messages: [
        ...EARLIER,
        message('u2', 'user', 'Next'),
        message('a2', 'assistant', 'New reply.')
      ],
      isWorking: false
    })
    await vi.advanceTimersByTimeAsync(1000)
    p.loop[act]()
    await p.voiceEnds()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(p.micOpen()).toBe(false)
  }
})

it('stays muted rather than hear another reply read over the call', async () => {
  const p = await callInProgress()
  p.loop.otherVoiceStarted()
  await vi.advanceTimersByTimeAsync(1000)
  expect(p.loop.getState()).toEqual({ phase: 'listening', muted: true })
  expect(p.micOpen()).toBe(false)
})

it('shows muted when something else closes the mic, and hands back words heard after leaving', async () => {
  const p = await callInProgress()
  await vi.advanceTimersByTimeAsync(200)
  p.cancelMicFromComposer()
  await vi.advanceTimersByTimeAsync(200)
  expect(p.loop.getState().muted).toBe(true)

  const q = await callInProgress()
  q.loop.leave()
  expect(q.micOpen()).toBe(true)
  expect(await q.say('Half a thought')).toBe(false)
  expect(q.sent).toEqual([])
})
