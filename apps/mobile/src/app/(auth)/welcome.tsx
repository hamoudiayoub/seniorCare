import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Button, LanguageToggle, Screen, T } from '../../components/ui';

export default function Welcome() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8, marginTop: 24 }}>
        <T variant="huge" center>
          💊🤝
        </T>
        <T variant="title" center accessibilityRole="header">
          {t('welcome.title')}
        </T>
        <T center color={theme.muted}>
          {t('welcome.subtitle')}
        </T>
      </View>
      <LanguageToggle />
      <Button
        testID="welcome-senior"
        big
        icon="👵"
        label={t('welcome.senior')}
        hint={t('welcome.seniorHint')}
        onPress={() => router.push('/pair')}
      />
      <Button
        testID="welcome-caregiver"
        variant="secondary"
        icon="👩‍👦"
        label={t('welcome.caregiver')}
        hint={t('welcome.caregiverHint')}
        onPress={() => router.push({ pathname: '/login', params: { mode: 'caregiver' } })}
      />
      <Button
        variant="ghost"
        label={t('welcome.autonomous')}
        onPress={() => router.push({ pathname: '/login', params: { mode: 'autonomous' } })}
      />
      <T variant="small" center color={theme.muted}>
        {t('welcome.footer')}
      </T>
    </Screen>
  );
}
