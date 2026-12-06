import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Platform } from 'react-native';
import { SpaceTheme } from '../../components/theme-context';
import { usePlanStore } from '../../features/senior/engine';
import { usePushRegistration } from '../../lib/push';
import { ACTION_SNOOZE, ACTION_TAKEN, setupNotifications } from '../../lib/reminders';

const REFRESH_EVERY_MS = 15 * 60_000;

function openFromNotification(response: Notifications.NotificationResponse) {
  const data = response.notification.request.content.data as { doseIds?: string[] } | undefined;
  const ids = data?.doseIds ?? [];
  const store = usePlanStore.getState();
  if (response.actionIdentifier === ACTION_SNOOZE) {
    for (const id of ids) void store.snooze(id).catch(() => undefined);
    return;
  }
  const [first] = ids;
  if (ids.length === 1 && first) {
    router.push({
      pathname: '/senior/dose/[id]',
      params: { id: first, ...(response.actionIdentifier === ACTION_TAKEN ? { action: 'taken', source: 'notification' } : {}) },
    });
  } else {
    router.push('/senior');
  }
}

/**
 * Senior space: loads the offline plan, keeps local reminders in sync and reacts to taps on
 * reminder notifications (including the "I took it" / "in 15 min" action buttons).
 */
export default function SeniorLayout() {
  const { t, i18n } = useTranslation();
  usePushRegistration();

  useEffect(() => {
    const store = usePlanStore.getState();
    void store.loadCached().then(() => store.refresh().catch(() => undefined));
    const timer = setInterval(() => void usePlanStore.getState().refresh().catch(() => undefined), REFRESH_EVERY_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void usePlanStore.getState().refresh().catch(() => undefined);
    });
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, []);

  // Channels/categories carry translated labels: re-register when the language changes.
  useEffect(() => {
    void setupNotifications(t).catch(() => undefined);
    const plan = usePlanStore.getState().plan;
    if (plan) void usePlanStore.getState().refresh().catch(() => undefined);
  }, [t, i18n.language]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const responses = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    const received = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data as { type?: string } | undefined;
      if (data?.type === 'plan.updated') void usePlanStore.getState().refresh().catch(() => undefined);
    });
    void Notifications.getLastNotificationResponseAsync().then((last) => {
      if (last && Date.now() - last.notification.date < 5 * 60_000) openFromNotification(last);
    });
    return () => {
      responses.remove();
      received.remove();
    };
  }, []);

  return (
    <SpaceTheme space="senior">
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
    </SpaceTheme>
  );
}
