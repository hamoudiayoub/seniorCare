import type { AuthSession } from '@seniorcare/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Button, Card, Field, Screen, T, ToggleRow } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';

/** Password-less senior onboarding (ADR-0005): a 6-digit code from the family + explicit consent. */
export default function Pair() {
  const { t } = useTranslation();
  const theme = useTheme();
  const signIn = useSession((s) => s.signIn);
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!consent) return setError(t('pair.consentRequired'));
    setError(null);
    setBusy(true);
    try {
      const session = await api.post<AuthSession>(
        '/v1/auth/pair',
        { code, consent: true, device: { platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web' } },
        { auth: false },
      );
      await signIn(session);
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError && err.isNetwork ? t('common.networkError') : t('pair.invalid'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('pair.title')}
      </T>
      <T color={theme.muted}>{t('pair.hint')}</T>
      <Field
        testID="pair-code"
        label="Code"
        keyboardType="number-pad"
        maxLength={6}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
        style={{ letterSpacing: 12, fontSize: theme.font.huge, textAlign: 'center', minHeight: 96 }}
        error={error}
      />
      <Card>
        <ToggleRow label={t('pair.consent')} value={consent} onChange={setConsent} />
      </Card>
      <Button testID="pair-submit" big label={t('pair.submit')} loading={busy} disabled={code.length !== 6} onPress={submit} />
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
