import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Mic, MicOff, PhoneOff, Square, type LucideIcon } from 'lucide-react-native'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { pressedStyle, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { useRunningMobileVoiceCall, type MobileVoiceCall } from './mobile-voice-call-context'

/** A running voice call above the composer: what it is doing, then Stop speaking, Mute and End. */
export function MobileVoiceCallBar(): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const call = useRunningMobileVoiceCall()
  if (!call) {
    return null
  }
  const listening = call.phase === 'listening' && !call.muted
  return (
    <View style={styles.bar} testID="voice-call-bar">
      <View
        style={[
          styles.dot,
          {
            backgroundColor: listening
              ? colors.agentDone
              : call.phase === 'listening'
                ? colors.textMuted
                : colors.agentWorking
          }
        ]}
      />
      <Text style={styles.status} numberOfLines={2} accessibilityLiveRegion="polite">
        {statusText(call, t)}
      </Text>
      {call.phase === 'speaking' ? (
        <CallControl
          icon={Square}
          label={t('chat.voiceCall.stopSpeaking', 'Stop speaking')}
          onPress={call.skipSpeaking}
        />
      ) : null}
      <CallControl
        icon={call.muted ? MicOff : Mic}
        label={call.muted ? t('chat.voiceCall.unmute', 'Unmute') : t('chat.voiceCall.mute', 'Mute')}
        selected={call.muted}
        onPress={call.toggleMute}
      />
      <CallControl
        icon={PhoneOff}
        label={t('chat.voiceCall.end', 'End voice call')}
        destructive
        onPress={call.end}
      />
    </View>
  )
}

function statusText(call: MobileVoiceCall, t: ReturnType<typeof useMobileTranslation>): string {
  if (call.phase === 'speaking') {
    return t('chat.voiceCall.speaking', 'Speaking…')
  }
  if (call.phase === 'thinking') {
    return call.needsAnswer
      ? t('chat.voiceCall.needsAnswer', 'Answer in the chat to go on')
      : t('chat.voiceCall.thinking', 'Thinking…')
  }
  return call.muted
    ? t('chat.voiceCall.muted', 'Muted')
    : t('chat.voiceCall.listening', 'Listening…')
}

function CallControl({
  icon: Icon,
  label,
  selected,
  destructive = false,
  onPress
}: {
  icon: LucideIcon
  label: string
  selected?: boolean
  destructive?: boolean
  onPress: () => void
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [
        styles.control,
        destructive && styles.destructive,
        pressed && pressedStyle
      ]}
      onPress={onPress}
    >
      <Icon size={18} color={destructive ? colors.onStatusRed : colors.textPrimary} />
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.chatPanel,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle
  },
  dot: { width: 8, height: 8, borderRadius: radii.pill },
  status: { flex: 1, color: colors.textPrimary, fontSize: typography.bodySize, fontWeight: '600' },
  // Full-size targets: a call is worked one-handed and at a glance.
  control: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.composerControl
  },
  destructive: { backgroundColor: colors.statusRed }
}))
