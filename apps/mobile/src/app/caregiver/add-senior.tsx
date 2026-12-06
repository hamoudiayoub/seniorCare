import type { Locale } from '@seniorcare/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, Field, Screen, Segmented, T, ToggleRow } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useCreateSenior } from '../../lib/api/queries';

export default function AddSenior() {
  const { t } = useTranslation();
  const create = useCreateSenior();
  const [displayName, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [locale, setLocale] = useState<Locale>('ar');
  const [cognitive, setCognitive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    try {
      const senior = await create.mutateAsync({
        displayName: displayName.trim(),
        relationship: relationship.trim(),
        locale,
        ...(birthYear ? { birthYear: Number(birthYear) } : {}),
        settings: { cognitiveSafetyMode: cognitive },
      });
      router.replace({ pathname: '/caregiver/senior/[id]/code', params: { id: senior.id, kind: 'pairing' } });
    } catch (err) {
      setError(err instanceof ApiError && err.problem?.errors ? err.problem.errors.map((e) => e.message).join('\n') : t('common.error'));
    }
  }

  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('addSenior.title')}
      </T>
      <Card>
        <Field testID="senior-name" label={t('addSenior.name')} value={displayName} onChangeText={setName} placeholder="Ahmed" />
        <Field
          testID="senior-relationship"
          label={t('addSenior.relationship')}
          value={relationship}
          onChangeText={setRelationship}
          placeholder={t('addSenior.relationshipPlaceholder')}
        />
        <Field
          label={`${t('addSenior.birthYear')} (${t('common.optional')})`}
          value={birthYear}
          onChangeText={(v) => setBirthYear(v.replace(/\D/g, ''))}
          keyboardType="number-pad"
          maxLength={4}
        />
        <Segmented
          label={t('addSenior.language')}
          value={locale}
          onChange={setLocale}
          options={[
            { value: 'ar', label: 'العربية' },
            { value: 'fr', label: 'Français' },
          ]}
        />
        <ToggleRow label={t('addSenior.cognitive')} hint={t('seniorSettings.cognitiveHint')} value={cognitive} onChange={setCognitive} />
      </Card>
      {error ? <Banner tone="danger" text={error} /> : null}
      <Button
        testID="senior-create"
        label={t('addSenior.submit')}
        loading={create.isPending}
        disabled={displayName.trim().length < 2 || !relationship.trim()}
        onPress={submit}
      />
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
