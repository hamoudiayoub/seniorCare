import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Loading, Screen, T } from '../../../../components/ui';
import { TreatmentForm } from '../../../../features/treatments/TreatmentForm';
import { useTreatments } from '../../../../lib/api/queries';

export default function TreatmentScreen() {
  const { t } = useTranslation();
  const { id, treatmentId } = useLocalSearchParams<{ id: string; treatmentId?: string }>();
  const treatments = useTreatments(id);
  if (treatmentId && treatments.isLoading) return <Loading />;
  const treatment = treatments.data?.find((x) => x.id === treatmentId);
  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {treatment ? t('treatment.editTitle') : t('treatment.newTitle')}
      </T>
      <TreatmentForm key={treatment?.version ?? 'new'} seniorId={id} treatment={treatment} onDone={() => router.back()} />
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
