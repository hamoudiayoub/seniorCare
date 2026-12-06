import { INTRO_AUDIO, type IntroAudio, type Senior } from '@seniorcare/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../components/theme-context';
import { Button, Card, LanguageToggle, Screen, Segmented, T, ToggleRow } from '../../components/ui';
import { usePlanStore } from '../../features/senior/engine';
import { api } from '../../lib/api';
import { confirmAsync } from '../../lib/dialog';
import { useSession } from '../../lib/session';

/** Senior settings: kept to the essentials (language, voice, intro). Safety settings belong to the family. */
export default function SeniorSettings() {
  const { t } = useTranslation();
  const theme = useTheme();
  const plan = usePlanStore((s) => s.plan);
  const signOut = useSession((s) => s.signOut);
  const locale = useSession((s) => s.locale);
  const settings = plan?.senior.settings;

  async function update(patch: Partial<Senior['settings']>) {
    if (!plan) return;
    usePlanStore.setState({ plan: { ...plan, senior: { ...plan.senior, settings: { ...plan.senior.settings, ...patch } } } });
    await api.patch(`/v1/seniors/${plan.senior.id}/settings`, patch).catch(() => undefined);
    void usePlanStore.getState().refresh().catch(() => undefined);
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('senior.settings')}
      </T>
      <Card>
        <LanguageToggle />
      </Card>
      {settings ? (
        <Card>
          <ToggleRow label={t('seniorSettings.voice')} value={settings.voiceEnabled} onChange={(v) => void update({ voiceEnabled: v })} />
          <Segmented<IntroAudio>
            label={t('seniorSettings.intro')}
            value={settings.introAudio}
            onChange={(v) => void update({ introAudio: v })}
            options={INTRO_AUDIO.map((v) => ({ value: v, label: t(`seniorSettings.intro${v}`) }))}
          />
        </Card>
      ) : null}
      {settings?.selfManaged ? (
        <Button icon="💊" label={t('dashboard.treatments')} onPress={() => router.push('/senior/treatments')} />
      ) : null}
      <Button
        variant="secondary"
        label={t('common.signOut')}
        onPress={async () => {
          await api.post('/v1/auth/logout', { refreshToken: useSession.getState().session?.refreshToken }, { auth: false }).catch(() => undefined);
          await signOut();
        }}
      />
      <Button
        variant="ghost"
        label={t('account.delete')}
        onPress={async () => {
          if (await confirmAsync(t('account.deleteConfirm'), { ok: t('account.delete'), cancel: t('common.cancel') })) {
            await api.delete('/v1/me').catch(() => undefined);
            await signOut();
          }
        }}
      />
      <T variant="small" color={theme.muted}>
        {t('account.legal')} ({locale.toUpperCase()})
      </T>
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
