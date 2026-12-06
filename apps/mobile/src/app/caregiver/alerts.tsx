import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorState, Loading, Screen, T } from '../../components/ui';
import { AlertItem } from '../../features/caregiver/components';
import { useAcknowledgeAlert, useAlerts } from '../../lib/api/queries';

export default function Alerts() {
  const { t } = useTranslation();
  const alerts = useAlerts();
  const ack = useAcknowledgeAlert();
  return (
    <Screen>
      <T variant="title" accessibilityRole="header">
        {t('alerts.title')}
      </T>
      {alerts.isLoading ? <Loading /> : null}
      {alerts.isError ? <ErrorState onRetry={() => void alerts.refetch()} /> : null}
      {alerts.data?.items.length === 0 ? (
        <Card tone="success">
          <T>{t('alerts.empty')}</T>
        </Card>
      ) : null}
      {alerts.data?.items.map((a) => (
        <AlertItem key={a.id} alert={a} busy={ack.isPending && ack.variables === a.id} onAck={() => ack.mutate(a.id)} />
      ))}
      <Button variant="ghost" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
