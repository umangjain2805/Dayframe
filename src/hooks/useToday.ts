import { createContext, useContext } from 'react';
import type { DateKey } from '../types';

export interface Clock {
  now: Date;
  today: DateKey;
}

export const ClockContext = createContext<Clock>({ now: new Date(), today: '' });

/** Shared clock so every widget agrees on "now" and rolls over at midnight together. */
export function useClock(): Clock {
  return useContext(ClockContext);
}
