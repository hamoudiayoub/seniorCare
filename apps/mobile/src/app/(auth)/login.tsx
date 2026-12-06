import { normalizeMoroccanMobile, type AuthSession, type OtpRequestResponse } from '@seniorcare/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Banner, Button, Field, Screen, T } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';

/** Phone + SMS one-time code (FR-01). Used by caregivers and autonomous seniors. */
export default function Login() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const role = mode === 'autonomous' ? 'SENIOR' : 'CAREGIVER';
  const locale = useSession((s) => s.locale);
  const signIn = useSession((s) => s.signIn);

  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<OtpRequestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const describe = (err: unknown) => {
    if (err instanceof ApiError) {
      if (err.isNetwork) return t('common.networkError');
      const key = `auth.${err.code}`;
      return i18nHas(t, key) ? t(key) : t('common.error');
    }
    return t('common.error');
  };

  async function requestCode() {
    setError(null);
    if (!normalizeMoroccanMobile(phone)) return setError(t('auth.invalidPhone'));
    setBusy(true);
    try {
      setSent(await api.post<OtpRequestResponse>('/v1/auth/otp/request', { phone }, { auth: false }));
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setError(null);
    setBusy(true);
    try {
      const session = await api.post<AuthSession>(
        '/v1/auth/otp/verify',
        {
          phone,
          code,
          role,
          locale,
          ...(name.trim() ? { displayName: name.trim() } : {}),
          device: { platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web' },
        },
        { auth: false },
      );
      await signIn(session);
      router.replace('/');
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {role === 'SENIOR' ? t('auth.autonomousTitle') : t('auth.caregiverTitle')}
      </T>
      {!sent ? (
        <>
          <Field
            testID="login-phone"
            label={t('auth.phoneLabel')}
            placeholder={t('auth.phonePlaceholder')}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            value={phone}
            onChangeText={setPhone}
            error={error}
          />
          <Button testID="login-send" label={t('auth.sendCode')} loading={busy} onPress={requestCode} />
        </>
      ) : (
        <>
          <T color={theme.muted}>{t('auth.codeSentTo', { phone })}</T>
          {sent.devCode ? <Banner tone="info" text={t('auth.devCode', { code: sent.devCode })} /> : null}
          <Field
            testID="login-code"
            label={t('auth.codeLabel')}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
            style={{ letterSpacing: 8, fontSize: theme.font.title, textAlign: 'center' }}
            error={error}
          />
          <Field label={`${t('auth.nameLabel')} (${t('common.optional')})`} value={name} onChangeText={setName} autoComplete="given-name" />
          <Button testID="login-verify" label={t('auth.verify')} loading={busy} disabled={code.length !== 6} onPress={verify} />
          <Button variant="ghost" label={t('auth.changePhone')} onPress={() => (setSent(null), setCode(''))} />
        </>
      )}
      <T variant="small" color={theme.muted}>
        {t('auth.privacy')}
      </T>
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}

function i18nHas(t: (k: string) => string, key: string): boolean {
  return t(key) !== key;
}
