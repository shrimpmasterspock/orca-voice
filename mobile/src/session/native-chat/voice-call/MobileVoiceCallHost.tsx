import { useCallback, type ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import type { MobileNativeChatController } from '../mobile-native-chat-controller-contract'
import { useMobileNativeChatBotAnswers } from '../mobile-native-chat-bot-identity'
import { MobileVoiceCallContext } from './mobile-voice-call-context'
import { useMobileVoiceCall, type MobileVoiceCallArgs } from './use-mobile-voice-call'

/** The chat's surface, offering its composer a hands-free voice call in a bot's chats only. */
export function MobileVoiceCallHost({
  style,
  controller,
  sendSurfaceId,
  onClearSendError,
  send,
  startTurn,
  showToast,
  children
}: Pick<MobileVoiceCallArgs, 'startTurn' | 'send' | 'showToast'> & {
  style: StyleProp<ViewStyle>
  controller: MobileNativeChatController
  sendSurfaceId: string
  onClearSendError: () => void
  children: ReactNode
}): React.JSX.Element {
  const sendSpoken = useCallback(
    (text: string) => {
      onClearSendError()
      return send(text)
    },
    [onClearSendError, send]
  )
  const prompt =
    controller.nativeChatAsk ?? controller.nativeChatPermission ?? controller.nativeChatQuestion
  const call = useMobileVoiceCall({
    scopeKey: sendSurfaceId,
    messages: controller.nativeChatSession.messages,
    isWorking: controller.nativeChatTurnActive,
    needsAnswer: prompt !== null,
    startTurn,
    send: sendSpoken,
    showToast
  })
  const inBotChat = useMobileNativeChatBotAnswers()
  const offered = inBotChat && startTurn !== undefined
  return (
    <MobileVoiceCallContext.Provider value={offered || call.phase !== 'off' ? call : null}>
      <View style={style}>{children}</View>
    </MobileVoiceCallContext.Provider>
  )
}
