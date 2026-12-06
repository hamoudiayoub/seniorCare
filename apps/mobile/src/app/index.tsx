import { Redirect } from 'expo-router';
import { useSession } from '../lib/session';

/** Entry point: routes each role to its own space. */
export default function Index() {
  const role = useSession((s) => s.session?.user.role);
  if (role === 'SENIOR') return <Redirect href="/senior" />;
  if (role === 'CAREGIVER') return <Redirect href="/caregiver" />;
  return <Redirect href="/welcome" />;
}
