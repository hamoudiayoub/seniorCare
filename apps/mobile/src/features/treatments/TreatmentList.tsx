import type { Treatment } from '@seniorcare/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Row, T } from '../../components/ui';
import { medName, quantity } from '../../lib/format';

export function TreatmentList({ treatments, onSelect }: { treatments: Treatment[]; onSelect?: (t: Treatment) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const active = treatments.filter((x) => x.status === 'ACTIVE');
  return (
    <View style={{ gap: 8 }}>
      {active.map((tr) => (
        <Pressable
          key={tr.id}
          accessibilityRole="button"
          disabled={!onSelect}
          onPress={() => onSelect?.(tr)}
          style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card, gap: 4 }}
        >
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold style={{ flex: 1 }}>
              {medName(tr)}
            </T>
            <T variant="small" color={theme.muted}>
              {t('dashboard.perDay', { n: tr.timesOfDay.length })}
            </T>
          </Row>
          <T variant="small" color={theme.muted}>
            {[quantity(tr), tr.timesOfDay.join(' · '), tr.mealInstruction !== 'NONE' ? t(`meal.${tr.mealInstruction}`) : '']
              .filter(Boolean)
              .join(' — ')}
          </T>
          {tr.stockQuantity !== null ? (
            <T
              variant="small"
              color={tr.lowStockThreshold !== null && tr.stockQuantity <= tr.lowStockThreshold ? theme.danger : theme.muted}
            >
              {t('dashboard.stock', { n: tr.stockQuantity })}
            </T>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
