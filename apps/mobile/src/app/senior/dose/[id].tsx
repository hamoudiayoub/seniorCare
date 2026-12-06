import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../../components/theme-context';
import { Button, Card, Row, Screen, T } from '../../../components/ui';
import { PillDot } from '../../../features/senior/components';
import { usePlanStore, type ConfirmOutcome } from '../../../features/senior/engine';
import { clockTime, mealText, medName, quantity } from '../../../lib/format';
import { useSession } from '../../../lib/session';
import { speak, stopSpeaking } from '../../../lib/voice';

type View_ =
  | { kind: 'ask' }
  | { kind: 'busy' }
  | { kind: 'snoozed' }
  | ConfirmOutcome;

const AUTO_HOME_MS = 6_000;

/**
 * The confirmation screen from the user-tested prototype:
 * "Oui je l'ai pris / Non / Rappelle-moi dans 15 min", with spoken prompts and an explicit,
 * calm warning when the medicine was already taken (double-dose guard, finding R4).
 */
export default function DoseScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id, action, source } = useLocalSearchParams<{ id: string; action?: string; source?: string }>();
  const plan = usePlanStore((s) => s.plan);
  const confirm = usePlanStore((s) => s.confirm);
  const snooze = usePlanStore((s) => s.snooze);
  const locale = useSession((s) => s.locale);
  const dose = plan?.doses.find((d) => d.id === id);
  const settings = plan?.senior.settings;
  const name = plan?.senior.displayName ?? '';

  // A one-tap "J'AI PRIS" (home button or notification action) lands here already confirming.
  const autoConfirm = action === 'taken' && Boolean(dose);
  const initial: View_ = !dose
    ? { kind: 'not-found' }
    : autoConfirm
      ? { kind: 'busy' }
      : dose.status === 'TAKEN'
        ? { kind: 'already-taken', takenAt: dose.takenAt }
        : { kind: 'ask' };
  const [view, setView] = useState<View_>(initial);
  const autoRan = useRef(false);

  const say = (text: string, withIntro = false) =>
    speak(text, { enabled: settings?.voiceEnabled ?? true, locale, intro: withIntro ? settings?.introAudio : 'NONE' });

  const submit = (act: 'TAKEN' | 'SKIPPED', acknowledgeRisk = false) =>
    confirm(id, act, { acknowledgeRisk, source: source === 'notification' ? 'NOTIFICATION_ACTION' : 'SENIOR_APP' });

  function run(act: 'TAKEN' | 'SKIPPED', acknowledgeRisk = false) {
    setView({ kind: 'busy' });
    void submit(act, acknowledgeRisk).then(setView);
  }

  // Spoken prompt on arrival, or immediate confirmation after a one-tap "J'AI PRIS".
  useEffect(() => {
    if (!dose || autoRan.current) return;
    autoRan.current = true;
    if (autoConfirm) {
      // Also when the dose is already taken: the engine reports the re-take attempt so the
      // family is alerted (finding R4) while the senior sees the calm "already taken" screen.
      void submit('TAKEN').then(setView);
    } else if (dose.status === 'PENDING') {
      say(
        settings?.cognitiveSafetyMode
          ? t('voice.question', { name, med: medName(dose.medication) })
          : t('voice.reminder', { name, med: medName(dose.medication), qty: quantity(dose.medication), meal: mealText(t, dose.medication) }),
        true,
      );
    }
    return stopSpeaking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dose?.id]);

  // Voice feedback for each outcome.
  useEffect(() => {
    if (view.kind === 'ok' && view.action === 'TAKEN') say(t('voice.done', { name }));
    if (view.kind === 'blocked' || view.kind === 'already-taken') say(t('voice.blocked', { name }));
    if (view.kind === 'snoozed') say(t('dose.snoozed'));
    if (view.kind === 'ok' || view.kind === 'snoozed') {
      const timer = setTimeout(() => router.canGoBack() ? router.back() : router.replace('/senior'), AUTO_HOME_MS);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind]);

  const home = <Button big variant="secondary" label={t('dose.home')} onPress={() => router.replace('/senior')} />;
  const time = (iso: string | null) => (iso ? clockTime(iso, settings?.timezone) : '—');

  return (
    <Screen>
      {dose ? (
        <Card style={{ gap: 12 }}>
          <Row gap={16}>
            <PillDot color={dose.medication.pillColor} size={64} />
            <View style={{ flex: 1 }}>
              <T variant="title">{medName(dose.medication)}</T>
              <T>{[quantity(dose.medication), mealText(t, dose.medication)].filter(Boolean).join(' · ')}</T>
              <T color={theme.muted}>{t('senior.at', { time: dose.localTime })}</T>
            </View>
          </Row>
        </Card>
      ) : null}

      {view.kind === 'ask' ? (
        <>
          <T variant="title" center accessibilityRole="header">
            {t('dose.question')}
          </T>
          <Button testID="dose-yes" big variant="success" icon="✅" label={t('dose.yes')} onPress={() => run('TAKEN')} />
          <Button
            testID="dose-later"
            icon="⏰"
            label={t('dose.later')}
            onPress={async () => {
              setView({ kind: 'busy' });
              await snooze(id).catch(() => undefined);
              setView({ kind: 'snoozed' });
            }}
          />
          <Button testID="dose-no" variant="secondary" icon="✖️" label={t('dose.no')} onPress={() => run('SKIPPED')} />
        </>
      ) : null}

      {view.kind === 'busy' ? <Button big label="…" loading onPress={() => undefined} /> : null}

      {view.kind === 'ok' ? (
        <Card tone="success" style={{ alignItems: 'center' }}>
          <T variant="huge" center>
            {view.action === 'TAKEN' ? '🎉' : '👍'}
          </T>
          <T variant="title" center accessibilityRole="alert">
            {view.action === 'TAKEN' ? t('dose.doneTitle') : ''}
          </T>
          <T center>{view.synced ? (view.action === 'TAKEN' ? t('dose.done') : t('dose.skipped')) : t('dose.savedOffline')}</T>
        </Card>
      ) : null}

      {view.kind === 'snoozed' ? (
        <Card tone="primary">
          <T variant="title" center accessibilityRole="alert">
            ⏰ {t('dose.snoozed')}
          </T>
        </Card>
      ) : null}

      {view.kind === 'already-taken' || view.kind === 'blocked' ? (
        <Card tone="danger" style={{ alignItems: 'center' }}>
          <T variant="huge" center>
            ✋
          </T>
          <T variant="title" center color={theme.danger} accessibilityRole="alert">
            {view.kind === 'blocked'
              ? t('dose.blocked', { time: time(view.lastIntakeAt) })
              : t('dose.alreadyTaken', { time: time(view.takenAt) })}
          </T>
        </Card>
      ) : null}

      {view.kind === 'too-soon' ? (
        <Card tone="warning" style={{ gap: 16 }}>
          <T variant="title" accessibilityRole="alert">
            {t('dose.tooSoonTitle')}
          </T>
          <T>{t('dose.tooSoon', { time: time(view.lastIntakeAt) })}</T>
          <Button variant="secondary" label={t('common.cancel')} onPress={() => router.replace('/senior')} />
          <Button variant="danger" label={t('dose.confirmAnyway')} onPress={() => run('TAKEN', true)} />
        </Card>
      ) : null}

      {view.kind === 'not-due' ? (
        <Card tone="primary">
          <T variant="title" center>
            {t('dose.notDue', { time: dose?.localTime ?? '' })}
          </T>
        </Card>
      ) : null}

      {view.kind === 'not-found' ? (
        <Card>
          <T center>{t('dose.notFound')}</T>
        </Card>
      ) : null}

      {view.kind !== 'ask' && view.kind !== 'busy' ? home : null}
    </Screen>
  );
}
