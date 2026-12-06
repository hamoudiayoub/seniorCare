import { createContext, useContext } from 'react';

export const RealtimeContext = createContext(false);
export const useLive = () => useContext(RealtimeContext);
