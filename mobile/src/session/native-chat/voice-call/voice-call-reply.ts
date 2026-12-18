import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import { nativeChatMessageCopyText } from '../../../../../src/shared/native-chat/transcript/messages/native-chat-message-copy-text'
import { mobileMarkdownSpokenText } from '../../../components/markdown/parsing/mobile-markdown-spoken-text'

export type VoiceCallReply = {
  /** The reply's last row, whose Read aloud button shows Stop while the call speaks it. */
  id: string
  /** Empty when the reply has nothing to say aloud, such as only code. */
  text: string
}

/**
 * The bot's words since the user's newest message; null until both that message and a reply to it
 * are new to `known` (the rows there when it was sent), so an earlier reply is never read.
 */
export function voiceCallReplySince(
  messages: readonly NativeChatMessage[],
  known: ReadonlySet<string>
): VoiceCallReply | null {
  const asked = messages.findLastIndex((message) => message.role === 'user')
  if (asked === -1 || known.has(messages[asked].id)) {
    return null
  }
  const replies = messages
    .slice(asked + 1)
    .filter((message) => message.role === 'assistant' && !known.has(message.id))
  const last = replies.at(-1)
  if (!last) {
    return null
  }
  const text = replies
    .map((message) => mobileMarkdownSpokenText(nativeChatMessageCopyText(message)))
    .join('\n')
    .replace(/https?:\/\/\S+/g, '')
    .trim()
  return { id: last.id, text }
}
