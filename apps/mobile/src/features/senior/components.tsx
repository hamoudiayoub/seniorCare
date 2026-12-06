import type { Dose } from '@seniorcare/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Pill, Row, T } from '../../components/ui';
import { mealText, medName, quantity } from '../../lib/format';
import { statusColors } from '../../theme';

export function PillDot({ color, size = 28 }: { color: string | null; size?: number }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color ?? theme.primaryBg,
        borderWidth: 2,
        borderColor: theme.border,
      }}
    />
  );
}

/** One line of the senior's day: time, medicine, status. Large and readable. */
export function DoseRow({ dose, onPress }: { dose: Dose; onPress?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = statusColors[dose.status];
  const meal = mealText(t, dose.medication);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${dose.localTime}, ${medName(dose.medication)}, ${t(`senior.status.${dose.status}`)}`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        backgroundColor: theme.card,
        borderRadius: theme.radius,
        borderWidth: 2,
        borderColor: dose.status === 'PENDING' ? theme.border : colors.bg,
        padding: 16,
        gap: 6,
      }}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="title">{dose.localTime}</T>
        <Pill label={t(`senior.status.${dose.status}`)} fg={colors.fg} bg={colors.bg} />
      </Row>
      <Row gap={12}>
        <PillDot color={dose.medication.pillColor} />
        <View style={{ flex: 1 }}>
          <T bold>{medName(dose.medication)}</T>
          <T variant="small" color={theme.muted}>
            {[quantity(dose.medication), meal].filter(Boolean).join(' · ')}
          </T>
        </View>
      </Row>
    </Pressable>
  );
}
