export type HapticPattern = 'light' | 'medium' | 'heavy' | 'success' | 'error';

export function haptic(pattern: HapticPattern = 'light'): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  const durations: Record<HapticPattern, number | number[]> = {
    light: 10,
    medium: 24,
    heavy: 48,
    success: [15, 30, 15],
    error: [40, 28, 40],
  };
  try {
    navigator.vibrate(durations[pattern]);
  } catch {
    // Vibration API unavailable or blocked by user gesture policy
  }
}
