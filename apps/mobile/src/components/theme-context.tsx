import { createContext, useContext, type PropsWithChildren } from 'react';
import { caregiverTheme, seniorTheme, type Theme } from '../theme';

const ThemeContext = createContext<Theme>(caregiverTheme);

export function SpaceTheme({ space, children }: PropsWithChildren<{ space: 'senior' | 'caregiver' }>) {
  return <ThemeContext.Provider value={space === 'senior' ? seniorTheme : caregiverTheme}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
