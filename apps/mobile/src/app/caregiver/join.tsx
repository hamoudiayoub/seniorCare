import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, Field, Screen, T } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAcceptInvitation } from '../../lib/api/queries';

export default function Join() {
  const { t } = useTranslation();
  const accept = useAcceptInvitation();
  const [code, setCode] = useState('');
  const [relationship, setRelationship] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    try {
      const link = await accept.mutateAsync({ code, relationship: relationship.trim() });
      router.replace({ pathname: '/caregiver/senior/[id]', params: { id: link.seniorId } });
    } catch (err) {
      const key = err instanceof ApiError ? `join.${err.code}` : '';
      setError(key && t(key) !== key ? t(key) : t('common.error'));
    }
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('join.title')}
      </T>
      <Card>
        <Field label={t('join.code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
        <Field label={t('join.relationship')} value={relationship} onChangeText={setRelationship} placeholder={t('addSenior.relationshipPlaceholder')} />
      </Card>
      {error ? <Banner tone="danger" text={error} /> : null}
      <Button label={t('join.submit')} loading={accept.isPending} disabled={code.length !== 6 || !relationship.trim()} onPress={submit} />
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
