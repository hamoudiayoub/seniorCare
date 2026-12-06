import type { SeniorOverview } from '@seniorcare/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../components/theme-context';
import { Button, Card, ErrorState, Loading, Pill, ProgressBar, Row, T } from '../../components/ui';
import { LiveDot } from '../../features/caregiver/components';
import { isRtl } from '../../i18n';
import { useSeniors } from '../../lib/api/queries';
import { clockTime } from '../../lib/format';
import { useSession } from '../../lib/session';

function SeniorCard({ item }: { item: SeniorOverview }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { senior, link, today, openAlerts } = item;
  const ratio = today.total ? today.taken / today.total : 0;
  return (
    <Pressable
      testID={`senior-card-${senior.displayName}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/caregiver/senior/[id]', params: { id: senior.id } })}
    >
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T variant="title">{senior.displayName}</T>
            <T variant="small" color={theme.muted}>
              {link.relationship} · {senior.paired ? t('caregiver.paired') : t('caregiver.notPaired')}
            </T>
          </View>
          {openAlerts > 0 ? <Pill label={`🔔 ${t('caregiver.alertsCount', { n: openAlerts })}`} fg={theme.danger} bg={theme.dangerBg} /> : null}
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold>{t('caregiver.today', { taken: today.taken, total: today.total })}</T>
          {today.missed > 0 ? <Pill label={`${today.missed} ${t('senior.status.MISSED')}`} fg={theme.danger} bg={theme.dangerBg} /> : null}
        </Row>
        <ProgressBar value={ratio} color={today.missed > 0 ? theme.warning : theme.success} />
        {today.nextDoseAt ? (
          <T variant="small" color={theme.muted}>
            {t('caregiver.nextAt', { time: clockTime(today.nextDoseAt, senior.settings.timezone) })}
          </T>
        ) : null}
      </Card>
    </Pressable>
  );
}

/** Caregiver home: every followed senior with today's adherence at a glance (FR-50). */
export default function CaregiverHome() {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useSession((s) => s.locale);
  const seniors = useSeniors();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg, direction: isRtl(locale) ? 'rtl' : 'ltr' }}>
      <ScrollView
        contentContainerStyle={{ padding: theme.space, gap: theme.space, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={seniors.isRefetching} onRefresh={() => void seniors.refetch()} />}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="title" accessibilityRole="header">
            {t('caregiver.title')}
          </T>
          <LiveDot />
        </Row>
        <Row>
          <Button style={{ flex: 1 }} variant="secondary" icon="🔔" label={t('caregiver.alerts')} onPress={() => router.push('/caregiver/alerts')} />
          <Button style={{ flex: 1 }} variant="secondary" icon="👤" label={t('caregiver.account')} onPress={() => router.push('/caregiver/account')} />
        </Row>
        {seniors.isLoading ? <Loading /> : null}
        {seniors.isError ? <ErrorState onRetry={() => void seniors.refetch()} /> : null}
        {seniors.data?.length === 0 ? (
          <Card tone="primary">
            <T>{t('caregiver.empty')}</T>
          </Card>
        ) : null}
        {seniors.data?.map((item) => <SeniorCard key={item.senior.id} item={item} />)}
        <Button testID="add-senior" icon="➕" label={t('caregiver.add')} onPress={() => router.push('/caregiver/add-senior')} />
        <Button variant="ghost" label={t('caregiver.join')} onPress={() => router.push('/caregiver/join')} />
      </ScrollView>
    </SafeAreaView>
  );
}
