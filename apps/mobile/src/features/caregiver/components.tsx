import type { Alert, Dose } from '@seniorcare/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Button, Pill, Row, T } from '../../components/ui';
import { clockTime, dateTime, medName, quantity } from '../../lib/format';
import { severityColors, statusColors } from '../../theme';
import { useLive } from './realtime-context';

export function LiveDot() {
  const live = useLive();
  const { t } = useTranslation();
  const theme = useTheme();
  if (!live) return null;
  return (
    <Row gap={6} accessibilityLabel={t('caregiver.live')}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.success }} />
      <T variant="small" color={theme.success}>
        {t('caregiver.live')}
      </T>
    </Row>
  );
}

export function AlertItem({ alert, onAck, busy }: { alert: Alert; onAck?: () => void; busy?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = severityColors[alert.severity];
  const payload = alert.payload as { medication?: string; time?: string; stock?: string };
  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderRadius: theme.radius,
        borderWidth: 1,
        borderColor: theme.border,
        borderLeftWidth: 6,
        borderLeftColor: c.fg,
        padding: 12,
        gap: 4,
        opacity: alert.acknowledgedAt ? 0.6 : 1,
      }}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold style={{ flex: 1 }}>
          {t(`alerts.type.${alert.type}`)}
        </T>
        <Pill label={t(`alerts.severity.${alert.severity}`)} fg={c.fg} bg={c.bg} />
      </Row>
      <T variant="small">
        {[alert.seniorName, payload.medication, payload.time, payload.stock].filter(Boolean).join(' · ')}
      </T>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="small" color={theme.muted}>
          {dateTime(alert.createdAt)}
        </T>
        {alert.acknowledgedAt ? (
          <T variant="small" color={theme.muted}>
            ✓ {t('alerts.acknowledged')}
          </T>
        ) : onAck ? (
          <Button variant="secondary" label={t('alerts.ack')} onPress={onAck} loading={busy} style={{ minHeight: 36 }} />
        ) : null}
      </Row>
    </View>
  );
}

export function DoseTimelineItem({
  dose,
  timeZone,
  onMarkTaken,
  busy,
}: {
  dose: Dose;
  timeZone?: string;
  onMarkTaken?: () => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = statusColors[dose.status];
  const detail =
    dose.status === 'TAKEN' && dose.takenAt
      ? [t('dashboard.takenAt', { time: clockTime(dose.takenAt, timeZone) }), dose.late ? t('dashboard.late') : '', dose.source === 'CAREGIVER' ? t('dashboard.byCaregiver') : '']
          .filter(Boolean)
          .join(' · ')
      : quantity(dose.medication);
  return (
    <Row style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border, gap: 12 }}>
      <T bold style={{ width: 56 }}>
        {dose.localTime}
      </T>
      <View style={{ flex: 1, gap: 2 }}>
        <T>{medName(dose.medication)}</T>
        <T variant="small" color={theme.muted}>
          {detail}
        </T>
      </View>
      {onMarkTaken && (dose.status === 'PENDING' || dose.status === 'MISSED') ? (
        <Button variant="secondary" label={t('dashboard.markTaken')} onPress={onMarkTaken} loading={busy} style={{ minHeight: 36 }} />
      ) : (
        <Pill label={t(`senior.status.${dose.status}`)} fg={c.fg} bg={c.bg} />
      )}
    </Row>
  );
}
