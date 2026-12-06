import NetInfo from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import { useEffect } from 'react';
import { usePlanStore } from '../features/senior/engine';

/** Feeds connectivity to React Query (pauses queries) and to the senior offline engine. */
export function useNetworkSync(): void {
  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        const online = state.isConnected !== false && state.isInternetReachable !== false;
        onlineManager.setOnline(online);
        usePlanStore.getState().setOnline(online);
      }),
    [],
  );
}
