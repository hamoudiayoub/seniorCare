import { Alert, Platform } from 'react-native';

/** Cross-platform yes/no confirmation (React Native's Alert is a no-op on web). */
export function confirmAsync(message: string, labels: { ok: string; cancel: string }): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(message) ?? false);
  return new Promise((resolve) => {
    Alert.alert('', message, [
      { text: labels.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: labels.ok, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export function notify(message: string): void {
  if (Platform.OS === 'web') globalThis.alert?.(message);
  else Alert.alert('', message);
}
