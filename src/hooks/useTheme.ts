import { createContext, useContext } from 'react';
import type { ResolvedTheme } from '../lib/theme';

export const ThemeContext = createContext<ResolvedTheme>('dark');

export function useResolvedTheme(): ResolvedTheme {
  return useContext(ThemeContext);
}
