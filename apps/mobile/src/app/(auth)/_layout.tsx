import { Stack } from 'expo-router';
import { SpaceTheme } from '../../components/theme-context';

export default function AuthLayout() {
  return (
    <SpaceTheme space="senior">
      <Stack screenOptions={{ headerShown: false }} />
    </SpaceTheme>
  );
}
