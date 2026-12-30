import { createContext, useContext } from 'react';
import { TOKENS, type ResolvedTheme } from '../lib/theme';

export const ThemeContext = createContext<ResolvedTheme>({ name: 'dark', light: false, tokens: TOKENS.dark });

export function useResolvedTheme(): ResolvedTheme {
  return useContext(ThemeContext);
}
