import { INTRO_AUDIO, type IntroAudio, type SeniorSettings } from '@seniorcare/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, Loading, Row, Screen, Segmented, Stepper, T, ToggleRow } from '../../../../components/ui';
import { useTheme } from '../../../../components/theme-context';
import { ApiError } from '../../../../lib/api';
import { useCareLinks, useRevokeLink, useSenior, useUpdateSeniorSettings } from '../../../../lib/api/queries';
import { confirmAsync } from '../../../../lib/dialog';
import { useSession } from '../../../../lib/session';

/** Reminder, escalation and safety settings (FR-60) + the family circle (consent, FR-05). */
export default function SeniorSettingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.session?.user.id);
  const senior = useSenior(id);
  const links = useCareLinks(id);
  const update = useUpdateSeniorSettings(id);
  const revoke = useRevokeLink(id);
  // Local edits on top of the server settings (no effect needed to seed the form).
  const [edits, setEdits] = useState<Partial<SeniorSettings>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (!senior.data) return <Loading />;
  const draft: SeniorSettings = { ...senior.data.settings, ...edits };
  const set = (patch: Partial<SeniorSettings>) => setEdits((prev) => ({ ...prev, ...patch }));
  const minutes = (n: number) => t('common.minutes', { n });
  const myLink = links.data?.find((l) => l.caregiverId === me);

  async function save() {
    setMessage(null);
    try {
      const { timezone: _tz, ...patch } = draft;
      await update.mutateAsync(patch);
      setMessage({ tone: 'success', text: t('seniorSettings.saved') });
    } catch (err) {
      setMessage({ tone: 'danger', text: err instanceof ApiError && err.status === 403 ? err.message : t('common.error') });
    }
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('seniorSettings.title')} — {senior.data.displayName}
      </T>
      <Card>
        <ToggleRow label={`🛡️ ${t('seniorSettings.cognitive')}`} hint={t('seniorSettings.cognitiveHint')} value={draft.cognitiveSafetyMode} onChange={(v) => set({ cognitiveSafetyMode: v })} />
        <ToggleRow label={`🔊 ${t('seniorSettings.voice')}`} value={draft.voiceEnabled} onChange={(v) => set({ voiceEnabled: v })} />
        <Segmented<IntroAudio>
          label={t('seniorSettings.intro')}
          value={draft.introAudio}
          onChange={(v) => set({ introAudio: v })}
          options={INTRO_AUDIO.map((v) => ({ value: v, label: t(`seniorSettings.intro${v}`) }))}
        />
        <ToggleRow label={`🔒 ${t('seniorSettings.privacy')}`} hint={t('seniorSettings.privacyHint')} value={draft.privacyMode} onChange={(v) => set({ privacyMode: v })} />
      </Card>
      <Card>
        <Stepper label={t('seniorSettings.repeat')} value={draft.reminderRepeatMinutes} min={5} max={60} step={5} onChange={(v) => set({ reminderRepeatMinutes: v })} format={minutes} />
        <Stepper label={t('seniorSettings.maxRepeats')} value={draft.reminderMaxRepeats} min={0} max={6} onChange={(v) => set({ reminderMaxRepeats: v })} />
        <Stepper label={t('seniorSettings.escalation')} value={draft.escalationDelayMinutes} min={10} max={120} step={10} onChange={(v) => set({ escalationDelayMinutes: v })} format={minutes} />
        <Stepper label={t('seniorSettings.missed')} value={draft.missedAfterMinutes} min={30} max={360} step={30} onChange={(v) => set({ missedAfterMinutes: v })} format={minutes} />
      </Card>
      {message ? <Banner tone={message.tone} text={message.text} /> : null}
      <Button label={t('common.save')} loading={update.isPending} onPress={save} />

      <Card>
        <T bold>{t('dashboard.family')}</T>
        {links.data?.map((l) => (
          <Row key={l.id} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1 }}>
              {l.caregiverName} · {l.relationship}
              {'\n'}
              <T variant="small" color={theme.muted}>
                {l.role === 'PRIMARY' ? t('dashboard.primary') : t('dashboard.secondary')}
              </T>
            </T>
            {myLink?.role === 'PRIMARY' && l.caregiverId !== me ? (
              <Button
                variant="ghost"
                label={t('dashboard.revoke')}
                onPress={async () => {
                  if (await confirmAsync(`${t('dashboard.revoke')} ${l.caregiverName} ?`, { ok: t('dashboard.revoke'), cancel: t('common.cancel') })) {
                    revoke.mutate(l.id);
                  }
                }}
              />
            ) : null}
          </Row>
        ))}
      </Card>
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
