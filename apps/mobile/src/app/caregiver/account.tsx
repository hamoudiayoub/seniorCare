import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Banner, Button, Card, LanguageToggle, Screen, T } from '../../components/ui';
import { api } from '../../lib/api';
import { useMe, useUpdateMe } from '../../lib/api/queries';
import { APP_VERSION } from '../../lib/config';
import { confirmAsync } from '../../lib/dialog';
import { useSession } from '../../lib/session';

/** Account & data-subject rights (Law 09-08: access, portability, erasure — FR-61/62). */
export default function Account() {
  const { t } = useTranslation();
  const theme = useTheme();
  const me = useMe();
  const updateMe = useUpdateMe();
  const signOut = useSession((s) => s.signOut);
  const locale = useSession((s) => s.locale);
  const [info, setInfo] = useState<string | null>(null);

  async function exportData() {
    const data = await api.get<Record<string, unknown>>('/v1/me/export');
    const json = JSON.stringify(data, null, 2);
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'seniorcare-export.json' });
      a.click();
      URL.revokeObjectURL(url);
    }
    setInfo(t('account.exported', { size: Math.ceil(json.length / 1024) }));
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('account.title')}
      </T>
      <Card>
        <T variant="label">{t('account.name')}</T>
        <T bold>{me.data?.user.displayName ?? '…'}</T>
        <T variant="label">{t('account.phone')}</T>
        <T>{me.data?.user.phone ?? '—'}</T>
      </Card>
      <Card>
        <LanguageToggle />
        {me.data && me.data.user.locale !== locale ? (
          <Button variant="secondary" label={t('common.save')} onPress={() => updateMe.mutate({ locale })} loading={updateMe.isPending} />
        ) : null}
      </Card>
      {info ? <Banner tone="success" text={info} /> : null}
      <Button variant="secondary" icon="⬇️" label={t('account.export')} onPress={() => void exportData()} />
      <Button
        variant="secondary"
        label={t('common.signOut')}
        onPress={async () => {
          await api.post('/v1/auth/logout', { refreshToken: useSession.getState().session?.refreshToken }, { auth: false }).catch(() => undefined);
          await signOut();
        }}
      />
      <Button
        variant="danger"
        label={t('account.delete')}
        onPress={async () => {
          if (await confirmAsync(t('account.deleteConfirm'), { ok: t('account.delete'), cancel: t('common.cancel') })) {
            await api.delete('/v1/me');
            await signOut();
          }
        }}
      />
      <T variant="small" color={theme.muted}>
        {t('account.legal')}
      </T>
      <T variant="small" color={theme.muted}>
        {t('account.version', { version: APP_VERSION })}
      </T>
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
