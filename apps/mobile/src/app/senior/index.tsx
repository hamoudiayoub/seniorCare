import { EARLY_INTAKE_WINDOW_MINUTES } from '@seniorcare/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Banner, Button, Card, Loading, ProgressBar, Row, Screen, T } from '../../components/ui';
import { DoseRow, PillDot } from '../../features/senior/components';
import { usePlanStore } from '../../features/senior/engine';
import { localDate, mealText, medName, quantity } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useNow } from '../../lib/use-now';
import { speak } from '../../lib/voice';

/**
 * Senior home (Alert → Validation → Progress): one obvious next action, the day's progress,
 * and the list of today's medicines. No menu deeper than two levels.
 */
export default function SeniorHome() {
  const { t } = useTranslation();
  const theme = useTheme();
  const plan = usePlanStore((s) => s.plan);
  const online = usePlanStore((s) => s.online);
  const pendingSync = usePlanStore((s) => s.pendingSync);
  const locale = useSession((s) => s.locale);

  const now = new Date(useNow());
  const today = localDate(now, plan?.senior.settings.timezone);
  const doses = (plan?.doses ?? [])
    .filter((d) => d.localDate === today)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  if (!plan) return <Loading />;

  const taken = doses.filter((d) => d.status === 'TAKEN').length;
  const next = doses.find((d) => d.status === 'PENDING');
  const due = next ? Date.parse(next.snoozedUntil ?? next.scheduledAt) <= now.getTime() + 5 * 60_000 : false;
  // The one-tap button only appears when the intake would be accepted (not more than 2 h early).
  const takeable = next ? Date.parse(next.scheduledAt) - now.getTime() <= EARLY_INTAKE_WINDOW_MINUTES * 60_000 : false;
  const name = plan.senior.displayName;
  const settings = plan.senior.settings;

  const listen = () => {
    if (!next) return speak(doses.length ? t('senior.allDone') : t('senior.nothingToday'), { enabled: true, locale });
    const text = settings.cognitiveSafetyMode && !due
      ? t('voice.question', { name, med: medName(next.medication) })
      : t('voice.reminder', { name, med: medName(next.medication), qty: quantity(next.medication), meal: mealText(t, next.medication) });
    speak(text, { enabled: true, locale, intro: settings.introAudio });
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="title" accessibilityRole="header" style={{ flex: 1 }}>
          {now.getHours() < 17 ? t('senior.hello', { name }) : t('senior.goodEvening', { name })}
        </T>
        <Button variant="ghost" icon="🔊" label={t('senior.listen')} onPress={listen} style={{ minHeight: 56 }} />
      </Row>

      {!online ? <Banner text={t('common.offline')} /> : pendingSync > 0 ? <Banner tone="info" text={t('common.pendingSync', { n: pendingSync })} /> : null}

      {next ? (
        <Card tone={due ? 'primary' : undefined} style={{ gap: 14 }}>
          <T variant="label">{due ? t('senior.itsTime') : t('senior.nextDose')}</T>
          <Row gap={16}>
            <PillDot color={next.medication.pillColor} size={56} />
            <View style={{ flex: 1 }}>
              <T variant="title">{medName(next.medication)}</T>
              <T>{[quantity(next.medication), mealText(t, next.medication)].filter(Boolean).join(' · ')}</T>
              <T color={theme.muted}>{t('senior.at', { time: next.localTime })}</T>
            </View>
          </Row>
          {takeable ? (
            <Button
              testID="senior-take"
              big
              variant="success"
              icon="✅"
              label={t('senior.takeNow')}
              onPress={() => router.push({ pathname: '/senior/dose/[id]', params: { id: next.id, action: 'taken' } })}
            />
          ) : null}
        </Card>
      ) : (
        <Card tone="success">
          <T variant="title" center>
            {doses.length ? `🎉 ${t('senior.allDone')}` : t('senior.nothingToday')}
          </T>
        </Card>
      )}

      {doses.length > 0 ? (
        <View style={{ gap: 8 }}>
          <T bold>{t('senior.progress', { taken, total: doses.length })}</T>
          <ProgressBar value={taken / doses.length} color={theme.success} height={20} />
        </View>
      ) : null}

      <T variant="title" accessibilityRole="header">
        {t('senior.today')}
      </T>
      {doses.map((d) => (
        <DoseRow
          key={d.id}
          dose={d}
          onPress={d.status === 'PENDING' || d.status === 'TAKEN' ? () => router.push({ pathname: '/senior/dose/[id]', params: { id: d.id } }) : undefined}
        />
      ))}

      <Button variant="secondary" icon="⚙️" label={t('senior.settings')} onPress={() => router.push('/senior/settings')} />
    </Screen>
  );
}
