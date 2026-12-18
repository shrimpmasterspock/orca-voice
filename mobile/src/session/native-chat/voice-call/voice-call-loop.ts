import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import type { ReadAloudEnd } from '../../../platform/read-aloud/read-aloud-turn'
import type { MobileDictationVoiceCallTurn } from '../../../dictation/mobile-dictation-host-context'
import { voiceCallReplySince, type VoiceCallReply } from './voice-call-reply'

export type VoiceCallPhase = 'off' | 'listening' | 'thinking' | 'speaking'
export type VoiceCallState = { phase: VoiceCallPhase; muted: boolean }

export type VoiceCallDeps = {
  /** Starts a dictation whose words come to `turn`; false when the chat can't listen now. */
  openMic(turn: MobileDictationVoiceCallTurn): boolean
  /** Stops listening and transcribes what was heard. */
  finishMic(): void
  /** Stops listening and drops what was heard. */
  cancelMic(): void
  /** The dictation is starting, recording or transcribing. */
  micLive(): boolean
  /** When the open mic last heard the user, as Date.now(); 0 until it has. */
  lastHeardAt(): number
  /** Called inside the tap that starts the call: the phone lets only a tap start sound. */
  unlockSpeaker(): Promise<void>
  speak(reply: VoiceCallReply): Promise<ReadAloudEnd>
  stopSpeaking(): void
  /** A refused send has already put the words back in the composer. */
  send(text: string): Promise<boolean>
  onSpeakFailed(): void
}

const MIC_POLL_MS = 100
// The pause after speech that ends the user's turn.
const END_OF_TURN_MS = 1500
// The mic opens this long after the voice stops, so it never hears the speaker's tail.
const SPEAKER_TAIL_MS = 350
// A start that never reached the dictation leaves no mic to wait for.
const MIC_START_MS = 3000
// A silent mic is reopened this often, so no recording grows without end…
const SILENT_MIC_REOPEN_MS = 45_000
// …and a call nobody has spoken in this many times over is muted.
const SILENT_MIC_REOPENS = 6
// An accepted message that never starts a turn; a sleeping bot can take a while to wake.
const TURN_START_WAIT_MS = 45_000
// The transcript can trail the turn's end: wait this long for the reply's words.
const REPLY_WAIT_MS = 20_000
// Speak once the reply has stopped changing for this long, so a half-saved one isn't read.
const REPLY_SETTLE_MS = 600
// A reply with nothing to say aloud gets this long to gain words.
const UNSPOKEN_REPLY_WAIT_MS = 3000

export type VoiceCallLoop = ReturnType<typeof createVoiceCallLoop>

/**
 * A hands-free call: listen, send after a pause, wait for the bot's turn to end, speak its reply,
 * listen again. The mic is closed whenever the call is not listening, so it never hears the bot.
 */
export function createVoiceCallLoop(deps: VoiceCallDeps) {
  let state: VoiceCallState = { phase: 'off', muted: false }
  const listeners = new Set<() => void>()
  // Replaced on every move; an async answer that finds another one is stale.
  let step: object = {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let poll: ReturnType<typeof setInterval> | undefined
  let micOpen = false
  let silentReopens = 0
  let chat: { messages: readonly NativeChatMessage[]; isWorking: boolean } = {
    messages: [],
    isWorking: false
  }
  // The turn waited on; null until its send is accepted.
  let sent: { known: ReadonlySet<string>; turnStarted: boolean } | null = null

  function publish(next: Partial<VoiceCallState>): void {
    state = { ...state, ...next }
    listeners.forEach((listener) => listener())
  }

  function enter(phase: VoiceCallPhase): object {
    clearTimeout(timer)
    clearInterval(poll)
    sent = null
    step = {}
    publish({ phase })
    return step
  }

  function closeMic(): void {
    if (micOpen) {
      micOpen = false
      deps.cancelMic()
    }
  }

  function listen(delayMs = 0): void {
    const mine = enter('listening')
    if (!state.muted) {
      timer = setTimeout(() => openMic(mine), delayMs)
    }
  }

  function mute(): void {
    publish({ muted: true })
    listen()
    closeMic()
  }

  function openMic(mine: object): void {
    const openedAt = Date.now()
    let wasLive = false
    micOpen = true
    const opened = deps.openMic({
      transcript: (text) => {
        if (step !== mine) {
          return false
        }
        micOpen = false
        void submit(text)
        return true
      },
      failed: (nothingHeard) => {
        if (step !== mine) {
          return false
        }
        micOpen = false
        if (nothingHeard) {
          listen()
          return true
        }
        mute()
        return false
      }
    })
    if (step !== mine) {
      return
    }
    if (!opened) {
      micOpen = false
      mute()
      return
    }
    poll = setInterval(() => {
      if (!deps.micLive()) {
        // Cancelled from the composer, or never started: say so rather than leave a dead mic.
        if (wasLive || Date.now() - openedAt >= MIC_START_MS) {
          micOpen = false
          mute()
        }
        return
      }
      wasLive = true
      const heardAt = deps.lastHeardAt()
      if (heardAt > 0) {
        if (Date.now() - heardAt >= END_OF_TURN_MS) {
          clearInterval(poll)
          publish({ phase: 'thinking' })
          deps.finishMic()
        }
      } else if (Date.now() - openedAt >= SILENT_MIC_REOPEN_MS) {
        silentReopens += 1
        closeMic()
        if (silentReopens >= SILENT_MIC_REOPENS) {
          mute()
        } else {
          listen()
        }
      }
    }, MIC_POLL_MS)
  }

  async function submit(text: string): Promise<void> {
    silentReopens = 0
    const mine = enter('thinking')
    const known = new Set(chat.messages.map((message) => message.id))
    const accepted = await deps.send(text).catch(() => false)
    if (step !== mine) {
      return
    }
    if (!accepted) {
      end()
      return
    }
    sent = { known, turnStarted: false }
    awaitReply()
  }

  // Runs again on every change to the chat, which restarts the wait.
  function awaitReply(): void {
    if (!sent) {
      return
    }
    clearTimeout(timer)
    if (chat.isWorking) {
      sent.turnStarted = true
      return
    }
    const reply = voiceCallReplySince(chat.messages, sent.known)
    if (reply?.text) {
      timer = setTimeout(() => void speak(reply), REPLY_SETTLE_MS)
      return
    }
    const wait = reply
      ? UNSPOKEN_REPLY_WAIT_MS
      : sent.turnStarted
        ? REPLY_WAIT_MS
        : TURN_START_WAIT_MS
    timer = setTimeout(() => listen(), wait)
  }

  async function speak(reply: VoiceCallReply): Promise<void> {
    const mine = enter('speaking')
    const how = await deps.speak(reply)
    if (step !== mine) {
      return
    }
    if (how === 'replaced') {
      // Another reply is being read now; an open mic would hear it as the user.
      mute()
      return
    }
    if (how === 'failed') {
      deps.onSpeakFailed()
    }
    listen(SPEAKER_TAIL_MS)
  }

  function end(): void {
    const speaking = state.phase === 'speaking'
    enter('off')
    closeMic()
    if (speaking) {
      deps.stopSpeaking()
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start(): void {
      if (state.phase !== 'off') {
        return
      }
      silentReopens = 0
      publish({ muted: false })
      const mine = enter('listening')
      // The mic waits for the unlocking silence, whose end would otherwise cross the mic's audio focus.
      void deps.unlockSpeaker().then(() => {
        if (step === mine) {
          openMic(mine)
        }
      })
    },
    end,
    /** The app left the screen: the dictation finishes by itself, and its words go to the composer. */
    leave(): void {
      if (state.phase !== 'off') {
        micOpen = false
        end()
      }
    },
    toggleMute(): void {
      if (state.phase === 'off') {
        return
      }
      if (!state.muted) {
        if (state.phase === 'listening') {
          mute()
        } else {
          publish({ muted: true })
        }
        return
      }
      silentReopens = 0
      publish({ muted: false })
      if (state.phase === 'listening') {
        deps.stopSpeaking()
        listen(SPEAKER_TAIL_MS)
      }
    },
    skipSpeaking(): void {
      if (state.phase === 'speaking') {
        listen(SPEAKER_TAIL_MS)
        deps.stopSpeaking()
      }
    },
    /** Some reply's Read aloud button was tapped while the call listens. */
    otherVoiceStarted(): void {
      if (state.phase === 'listening' && !state.muted) {
        mute()
      }
    },
    updateChat(next: typeof chat): void {
      chat = next
      awaitReply()
    }
  }
}
