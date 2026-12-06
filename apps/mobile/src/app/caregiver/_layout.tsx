import { Stack } from 'expo-router';
import { SpaceTheme } from '../../components/theme-context';
import { usePushRegistration } from '../../lib/push';
import { useRealtime } from '../../lib/realtime';
import { RealtimeContext } from '../../features/caregiver/realtime-context';

export default function CaregiverLayout() {
  usePushRegistration();
  const live = useRealtime();
  return (
    <SpaceTheme space="caregiver">
      <RealtimeContext.Provider value={live}>
        <Stack screenOptions={{ headerShown: false }} />
      </RealtimeContext.Provider>
    </SpaceTheme>
  );
}
