import { EARLY_INTAKE_WINDOW_MINUTES } from '@seniorcare/shared';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../../../components/theme-context';
import { Button, Card, ErrorState, Loading, Row, Screen, T } from '../../../../components/ui';
import { AlertItem, DoseTimelineItem, LiveDot } from '../../../../features/caregiver/components';
import { TreatmentList } from '../../../../features/treatments/TreatmentList';
import {
  useAcknowledgeAlert,
  useAdherence,
  useAlerts,
  useDoses,
  useRecordIntake,
  useSenior,
  useTreatments,
} from '../../../../lib/api/queries';
import { addDays, localDate, percent, startOfLocalDay } from '../../../../lib/format';
import { useNow } from '../../../../lib/use-now';

/** Real-time adherence dashboard for one senior (FR-50..53). */
export default function SeniorDashboard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const senior = useSenior(id);
  const tz = senior.data?.settings.timezone;
  // A ±1 day window then a filter on the senior's local date: correct whatever the viewer's zone.
  // Every value is a day-level string, so query keys stay stable between clock ticks.
  const nowMs = useNow();
  const now = new Date(nowMs);
  const start = startOfLocalDay(now);
  const range = {
    from: addDays(start, -1).toISOString(),
    to: addDays(start, 2).toISOString(),
    weekFrom: localDate(addDays(now, -6), tz),
    today: localDate(now, tz),
  };

  const doses = useDoses(id, range.from, range.to);
  const treatments = useTreatments(id);
  const adherence = useAdherence(id, range.weekFrom, range.today);
  const alerts = useAlerts(id);
  const record = useRecordIntake(id);
  const ack = useAcknowledgeAlert();

  if (senior.isLoading) return <Loading />;
  if (senior.isError || !senior.data)
    return (
      <Screen>
        <ErrorState onRetry={() => void senior.refetch()} />
      </Screen>
    );
  const s = senior.data;
  const openAlerts = alerts.data?.items.filter((a) => !a.acknowledgedAt) ?? [];
  const todayDoses = (doses.data ?? []).filter((d) => d.localDate === range.today);
  const maxBar = 64;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="title" accessibilityRole="header">
            {s.displayName}
          </T>
          <T variant="small" color={theme.muted}>
            {s.paired ? t('caregiver.paired') : t('caregiver.notPaired')}
            {s.settings.cognitiveSafetyMode ? ` · 🛡️ ${t('seniorSettings.cognitive')}` : ''}
          </T>
        </View>
        <LiveDot />
      </Row>

      {!s.paired ? (
        <Button
          icon="📱"
          label={t('dashboard.pairPhone')}
          onPress={() =>
            router.push({
              pathname: '/caregiver/senior/[id]/code',
              params: { id, kind: 'pairing' },
            })
          }
        />
      ) : null}

      {openAlerts.map((a) => (
        <AlertItem
          key={a.id}
          alert={a}
          busy={ack.isPending && ack.variables === a.id}
          onAck={() => ack.mutate(a.id)}
        />
      ))}

      <Card>
        <T bold>{t('dashboard.today')}</T>
        {todayDoses.length === 0 ? <T color={theme.muted}>{t('dashboard.noDoses')}</T> : null}
        {todayDoses.map((d) => (
          <DoseTimelineItem
            key={d.id}
            dose={d}
            timeZone={tz}
            busy={record.isPending && record.variables?.doseId === d.id}
            onMarkTaken={
              Date.parse(d.scheduledAt) > nowMs + EARLY_INTAKE_WINDOW_MINUTES * 60_000
                ? undefined
                : () =>
                    record.mutate({
                      doseId: d.id,
                      body: {
                        clientEventId: Crypto.randomUUID(),
                        action: 'TAKEN',
                        occurredAt: new Date().toISOString(),
                      },
                    })
            }
          />
        ))}
      </Card>

      {adherence.data ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold>{t('dashboard.week')}</T>
            <T variant="small" color={theme.muted}>
              {t('dashboard.streak', { n: adherence.data.currentStreakDays })}
            </T>
          </Row>
          <Row style={{ justifyContent: 'space-around' }}>
            <View style={{ alignItems: 'center' }}>
              <T variant="huge" color={theme.primary}>
                {percent(adherence.data.totals.rate)}
              </T>
              <T variant="small" color={theme.muted}>
                {t('dashboard.adherence')}
              </T>
            </View>
            <View style={{ alignItems: 'center' }}>
              <T variant="huge">{percent(adherence.data.totals.onTimeRate)}</T>
              <T variant="small" color={theme.muted}>
                {t('dashboard.onTime')}
              </T>
            </View>
          </Row>
          <Row
            style={{ alignItems: 'flex-end', justifyContent: 'space-between', height: maxBar + 24 }}
            accessibilityLabel={t('dashboard.week')}
          >
            {adherence.data.days.map((d) => {
              const rate = d.rate ?? 0;
              return (
                <View key={d.date} style={{ alignItems: 'center', gap: 4, flex: 1 }}>
                  <View
                    style={{
                      width: 18,
                      height: Math.max(4, rate * maxBar),
                      borderRadius: 6,
                      backgroundColor:
                        d.scheduled === 0
                          ? theme.border
                          : rate >= 0.8
                            ? theme.success
                            : rate >= 0.5
                              ? theme.warning
                              : theme.danger,
                    }}
                  />
                  <T variant="small" color={theme.muted}>
                    {d.date.slice(8)}
                  </T>
                </View>
              );
            })}
          </Row>
        </Card>
      ) : null}

      <Card>
        <T bold>{t('dashboard.treatments')}</T>
        <TreatmentList
          treatments={treatments.data ?? []}
          onSelect={(tr) =>
            router.push({
              pathname: '/caregiver/senior/[id]/treatment',
              params: { id, treatmentId: tr.id },
            })
          }
        />
        <Button
          testID="add-treatment"
          icon="➕"
          label={t('dashboard.addTreatment')}
          onPress={() =>
            router.push({ pathname: '/caregiver/senior/[id]/treatment', params: { id } })
          }
        />
      </Card>

      <Row>
        <Button
          style={{ flex: 1 }}
          variant="secondary"
          icon="⚙️"
          label={t('dashboard.settings')}
          onPress={() =>
            router.push({ pathname: '/caregiver/senior/[id]/settings', params: { id } })
          }
        />
        <Button
          style={{ flex: 1 }}
          variant="secondary"
          icon="👨‍👩‍👧"
          label={t('dashboard.invite')}
          onPress={() =>
            router.push({ pathname: '/caregiver/senior/[id]/code', params: { id, kind: 'invite' } })
          }
        />
      </Row>
      <Button
        variant="ghost"
        label={t('common.back')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/caregiver'))}
      />
    </Screen>
  );
}
