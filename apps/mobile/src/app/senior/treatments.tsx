import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Loading, Screen, T } from '../../components/ui';
import { usePlanStore } from '../../features/senior/engine';
import { TreatmentForm } from '../../features/treatments/TreatmentForm';
import { TreatmentList } from '../../features/treatments/TreatmentList';
import { useTreatments } from '../../lib/api/queries';

/** Autonomous seniors manage their own treatments (self-managed profiles only, FR-14). */
export default function SeniorTreatments() {
  const { t } = useTranslation();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const seniorId = usePlanStore((s) => s.plan?.senior.id) ?? '';
  const treatments = useTreatments(seniorId);
  if (!seniorId || treatments.isLoading) return <Loading />;

  const done = () => {
    void usePlanStore.getState().refresh().catch(() => undefined);
    router.setParams({ edit: undefined });
    void treatments.refetch();
  };

  if (edit) {
    const current = treatments.data?.find((x) => x.id === edit);
    return (
      <Screen>
        <T variant="title">{current ? t('treatment.editTitle') : t('treatment.newTitle')}</T>
        <TreatmentForm seniorId={seniorId} treatment={current} onDone={done} />
        <Button variant="ghost" label={t('common.back')} onPress={() => router.setParams({ edit: undefined })} />
      </Screen>
    );
  }
  return (
    <Screen>
      <T variant="title">{t('dashboard.treatments')}</T>
      <TreatmentList treatments={treatments.data ?? []} onSelect={(x) => router.setParams({ edit: x.id })} />
      <Button icon="➕" label={t('dashboard.addTreatment')} onPress={() => router.setParams({ edit: 'new' })} />
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
