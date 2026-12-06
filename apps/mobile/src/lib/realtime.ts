import { REALTIME_EVENTS } from '@seniorcare/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL } from './config';
import { useSession } from './session';

/**
 * Live caregiver dashboard (FR-52): server events invalidate the matching React Query caches,
 * so screens re-render with fresh data without polling. Reconnects when the token rotates.
 */
export function useRealtime(): boolean {
  const token = useSession((s) => s.session?.accessToken);
  const role = useSession((s) => s.session?.user.role);
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token || role !== 'CAREGIVER') return;
    const socket = io(`${API_URL}/realtime`, {
      transports: ['websocket'],
      auth: { token },
      reconnectionDelayMax: 30_000,
    });
    const refreshSenior = (payload: { seniorId?: string }) => {
      void qc.invalidateQueries({ queryKey: ['seniors'] });
      if (payload?.seniorId) void qc.invalidateQueries({ queryKey: ['seniors', payload.seniorId] });
    };
    socket.on('ready', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(REALTIME_EVENTS.DOSE_UPDATED, refreshSenior);
    socket.on(REALTIME_EVENTS.PLAN_UPDATED, refreshSenior);
    socket.on(REALTIME_EVENTS.ALERT_CREATED, (payload: { seniorId?: string }) => {
      refreshSenior(payload);
      void qc.invalidateQueries({ queryKey: ['alerts'] });
    });
    socket.on(REALTIME_EVENTS.ALERT_UPDATED, () => void qc.invalidateQueries({ queryKey: ['alerts'] }));
    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [token, role, qc]);

  return connected;
}
