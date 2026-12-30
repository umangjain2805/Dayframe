import type { Settings } from '../types';
import { protectWellbeing } from './wellbeing';
import { toDateKey } from './date';
import { protectBox } from './strict';
import { tightenLimits, tightenUnlock } from './unlock';

/** Imports and resets go through strict-mode rules for every protected setting. */
export function protectSettings(current: Settings, incoming: Settings): Settings {
  const today = toDateKey(new Date());
  return {
    ...incoming,
    wellbeing: protectWellbeing(current.wellbeing, incoming.wellbeing, today),
    reels: protectWellbeing(current.reels, incoming.reels, today),
    unlock: protectBox(current.unlock, incoming.unlock, today, tightenUnlock),
    limits: protectBox(current.limits, incoming.limits, today, tightenLimits),
  };
}
