import type { CodeResponse } from '@seniorcare/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../../components/theme-context';
import { Button, Card, ErrorState, Loading, Screen, T } from '../../../../components/ui';
import { useInvitation, usePairingCode, useSenior } from '../../../../lib/api/queries';
import { clockTime } from '../../../../lib/format';

/** Shows a one-time 6-digit code: pairing the senior's phone, or inviting another relative. */
export default function CodeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id, kind } = useLocalSearchParams<{ id: string; kind: 'pairing' | 'invite' }>();
  const senior = useSenior(id);
  const pairing = usePairingCode(id);
  const invite = useInvitation(id);
  const mutation = kind === 'invite' ? invite : pairing;
  const [code, setCode] = useState<CodeResponse | null>(null);

  useEffect(() => {
    mutation.mutateAsync().then(setCode).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kind]);

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {kind === 'invite' ? t('code.inviteTitle') : t('code.pairingTitle')}
      </T>
      {mutation.isPending ? <Loading /> : null}
      {mutation.isError ? <ErrorState onRetry={() => mutation.mutateAsync().then(setCode).catch(() => undefined)} /> : null}
      {code ? (
        <Card tone="primary" style={{ alignItems: 'center', gap: 16 }}>
          <T testID="pairing-code" variant="huge" style={{ fontSize: 56, letterSpacing: 10 }} accessibilityRole="text">
            {code.code}
          </T>
          <T variant="small" color={theme.muted}>
            {t('code.expires', { time: clockTime(code.expiresAt) })}
          </T>
        </Card>
      ) : null}
      <T>
        {kind === 'invite' ? t('code.inviteHint') : t('code.pairingHint', { name: senior.data?.displayName ?? '' })}
      </T>
      <Button variant="secondary" label={t('common.close')} onPress={() => router.replace({ pathname: '/caregiver/senior/[id]', params: { id } })} />
    </Screen>
  );
}
