import type { ReactNode } from 'react'
import { MobileVoiceCallButton } from './MobileVoiceCallButton'
import { useRunningMobileVoiceCall } from './mobile-voice-call-context'

/** The composer's mic with the call button beside it. A running call works the mic itself, so it hides unless a failed recording still offers Retry. */
export function useMicWithVoiceCall(
  mic: ReactNode,
  state: { dictationFailed: boolean; callOffered: boolean; callDisabled: boolean }
): ReactNode {
  const call = useRunningMobileVoiceCall()
  if (!mic || (call && !state.dictationFailed)) {
    return null
  }
  return (
    <>
      {state.callOffered ? <MobileVoiceCallButton disabled={state.callDisabled} /> : null}
      {mic}
    </>
  )
}
