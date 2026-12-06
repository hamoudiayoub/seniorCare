import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API base URL resolution:
 * 1. `EXPO_PUBLIC_API_URL` (set per EAS build profile: staging / production),
 * 2. in development, the machine that serves the JS bundle (works on a physical phone with Expo Go),
 * 3. emulator loopback defaults.
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && devHost && devHost !== 'localhost') return `http://${devHost}:3000`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
}

export const API_URL = resolveApiUrl();

export const EAS_PROJECT_ID: string | undefined = (
  Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
)?.eas?.projectId;

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
