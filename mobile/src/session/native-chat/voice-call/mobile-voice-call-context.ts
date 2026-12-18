import { createContext, useContext } from 'react'
import type { VoiceCallState } from './voice-call-loop'

export type MobileVoiceCall = VoiceCallState & {
  start: () => void
  end: () => void
  toggleMute: () => void
  /** Cuts the spoken reply short and listens again. */
  skipSpeaking: () => void
  /** The bot waits on an answer only the chat's card can give. */
  needsAnswer: boolean
}

/** The chat's voice call; null where the chat offers none. */
export const MobileVoiceCallContext = createContext<MobileVoiceCall | null>(null)

/** The chat's voice call while it runs. */
export function useRunningMobileVoiceCall(): MobileVoiceCall | null {
  const call = useContext(MobileVoiceCallContext)
  return call && call.phase !== 'off' ? call : null
}
