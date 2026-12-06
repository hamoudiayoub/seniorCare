import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLocales } from 'expo-localization';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../i18n';
import { ApiError } from '../lib/api';
import { useNetworkSync } from '../lib/network';
import { useSession } from '../lib/session';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failures, error) => !(error instanceof ApiError && !error.isTransient) && failures < 2,
    },
    mutations: { retry: false },
  },
});

export default function RootLayout() {
  const status = useSession((s) => s.status);
  const role = useSession((s) => s.session?.user.role);
  const locale = useSession((s) => s.locale);
  useNetworkSync();

  useEffect(() => {
    const device = getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'fr';
    void useSession.getState().hydrate(device);
  }, []);

  useEffect(() => {
    void i18n.changeLanguage(locale);
  }, [locale]);

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined);
    if (status === 'signedOut') queryClient.clear();
  }, [status]);

  if (status === 'loading') return null;

  const signedIn = status === 'signedIn';
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && role === 'SENIOR'}>
            <Stack.Screen name="senior" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && role === 'CAREGIVER'}>
            <Stack.Screen name="caregiver" />
          </Stack.Protected>
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
