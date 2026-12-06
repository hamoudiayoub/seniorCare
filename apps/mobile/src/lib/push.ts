import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { ensureNotificationPermission, getPushToken } from './reminders';
import { useSession } from './session';

/** Registers the Expo push token of this device once per session (caregiver alerts, plan sync). */
export function usePushRegistration(): void {
  const userId = useSession((s) => s.session?.user.id);
  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    let cancelled = false;
    void (async () => {
      if (!(await ensureNotificationPermission())) return;
      const token = await getPushToken();
      if (!token || cancelled) return;
      await api.put('/v1/me/push-token', { pushToken: token, platform: Platform.OS }).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);
}
