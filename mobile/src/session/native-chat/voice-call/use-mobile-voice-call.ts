import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import {
  useMobileDictationHost,
  type MobileDictationVoiceCallTurn
} from '../../../dictation/mobile-dictation-host-context'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useReadAloudEngine } from '../../../platform/read-aloud/read-aloud'
import {
  onReadAloudStart,
  readAloud,
  stopReadAloud
} from '../../../platform/read-aloud/read-aloud-turn'
import { holdScreenAwake } from '../../../platform/screen-awake/screen-awake'
import { createVoiceCallLoop } from './voice-call-loop'
import type { MobileVoiceCall } from './mobile-voice-call-context'

export type MobileVoiceCallArgs = {
  /** The chat shown; another one ends the call. */
  scopeKey: string
  messages: readonly NativeChatMessage[]
  isWorking: boolean
  needsAnswer: boolean
  /** Absent where the chat offers no calls. */
  startTurn: ((turn: MobileDictationVoiceCallTurn) => boolean) | undefined
  send: (text: string) => Promise<boolean>
  showToast: ((message: string) => void) | undefined
}

/** Runs the hands-free call loop over the phone's dictation, the chat's send and read aloud. */
export function useMobileVoiceCall(args: MobileVoiceCallArgs): MobileVoiceCall {
  const { scopeKey, messages, isWorking, needsAnswer } = args
  const t = useMobileTranslation()
  const host = useMobileDictationHost()
  const engine = useReadAloudEngine()
  const latest = useRef({ ...args, host, engine, t })
  useLayoutEffect(() => {
    latest.current = { ...args, host, engine, t }
  })
  // When the words heard so far last grew, for a voice too quiet for the level meter.
  const wordsRef = useRef({ text: '', at: 0 })

  const [loop] = useState(() =>
    createVoiceCallLoop({
      openMic: (turn) => {
        wordsRef.current = { text: '', at: 0 }
        return latest.current.startTurn?.(turn) ?? false
      },
      finishMic: () => latest.current.host.stop(),
      cancelMic: () => void latest.current.host.getDictation().cancel(),
      micLive: () => {
        const { isStarting, isRecording, isProcessing } = latest.current.host.getDictation()
        return isStarting || isRecording || isProcessing
      },
      lastHeardAt: () => {
        const { isRecording, meter, transcriptSoFar } = latest.current.host.getDictation()
        if (!isRecording) {
          return 0
        }
        if (transcriptSoFar !== wordsRef.current.text) {
          wordsRef.current = { text: transcriptSoFar, at: Date.now() }
        }
        return meter.lastSpeechAt() || wordsRef.current.at
      },
      unlockSpeaker: () => {
        stopReadAloud()
        return latest.current.engine.unlock?.() ?? Promise.resolve()
      },
      speak: ({ id, text }) => readAloud(latest.current.engine, id, text),
      stopSpeaking: stopReadAloud,
      send: (text) => latest.current.send(text),
      onSpeakFailed: () =>
        latest.current.showToast?.(
          latest.current.t('chat.voiceCall.speakFailed', "Couldn't read the reply aloud")
        )
    })
  )
  const state = useSyncExternalStore(loop.subscribe, loop.getState)
  const running = state.phase !== 'off'

  useEffect(() => onReadAloudStart(loop.otherVoiceStarted), [loop])
  // Leaving the chat ends the call; nothing may open the mic behind the user.
  useEffect(() => () => loop.end(), [loop, scopeKey])
  useEffect(() => loop.updateChat({ messages, isWorking }), [loop, messages, isWorking])
  useEffect(() => {
    if (!running) {
      return
    }
    const release = holdScreenAwake()
    const leaving = AppState.addEventListener('change', (appState) => {
      // Android reports its microphone permission prompt as background too.
      if (appState === 'background' && !latest.current.host.getDictation().isStarting) {
        loop.leave()
      }
    })
    return () => {
      release()
      leaving.remove()
    }
  }, [loop, running])

  const canSpeak = engine.available
  return useMemo(
    () => ({
      ...state,
      needsAnswer,
      start: () => {
        if (canSpeak) {
          loop.start()
          return
        }
        latest.current.showToast?.(
          latest.current.t(
            'chat.voiceCall.noVoice',
            'Voice calls need a voice server. Add one in Orca on your computer, in Settings > Voice.'
          )
        )
      },
      end: loop.end,
      toggleMute: loop.toggleMute,
      skipSpeaking: loop.skipSpeaking
    }),
    [state, needsAnswer, canSpeak, loop]
  )
}
