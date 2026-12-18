import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'

const SCREEN_AWAKE_TAG = 'orca-voice-call'

/** Holds the screen on until the returned release runs; a refusal leaves the phone's own timeout. */
export function holdScreenAwake(): () => void {
  const held = activateKeepAwakeAsync(SCREEN_AWAKE_TAG).catch(() => {})
  return () => void held.then(() => deactivateKeepAwake(SCREEN_AWAKE_TAG)).catch(() => {})
}
