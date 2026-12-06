import { useEffect, useState } from 'react';

/**
 * Current time as state, refreshed every `intervalMs`.
 * Screens that stay open on a senior's phone all day (home, dashboard) must re-render when a dose
 * becomes due: reading `Date.now()` during render would freeze the "J'AI PRIS" button state.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
