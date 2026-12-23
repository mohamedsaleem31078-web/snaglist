import { useCallback } from 'react';
import { haptic, type HapticPattern } from '../lib/haptics';

export function useHaptics() {
  return useCallback((pattern: HapticPattern = 'light') => haptic(pattern), []);
}
