import { useContext } from 'react'
import { Pressable } from 'react-native'
import { AudioLines } from 'lucide-react-native'
import {
  COMPOSER_CONTROL_HIT_SLOP,
  composerInputStylesSheet
} from '../../../components/composer-input/composer-input-styles'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { MobileVoiceCallContext } from './mobile-voice-call-context'

/** Starts a voice call with the bot, beside the composer's mic; the call's own bar ends it. */
export function MobileVoiceCallButton({
  disabled
}: {
  disabled: boolean
}): React.JSX.Element | null {
  const styles = useThemedStyles(composerInputStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const call = useContext(MobileVoiceCallContext)
  if (!call || call.phase !== 'off') {
    return null
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('chat.voiceCall.start', 'Start voice call')}
      disabled={disabled}
      hitSlop={COMPOSER_CONTROL_HIT_SLOP}
      style={({ pressed }) => [
        styles.controlButton,
        pressed && styles.pressed,
        disabled && styles.disabled
      ]}
      onPress={call.start}
    >
      <AudioLines size={19} color={colors.textPrimary} />
    </Pressable>
  )
}
