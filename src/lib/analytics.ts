import { Platform } from 'react-native';

/**
 * Funnel events for Umami web analytics, on the web only. Names only: never amounts, emails or
 * anything from the bank. Does nothing when the Umami script isn't on the page.
 */
export type FunnelEvent = 'onboarding_done' | 'first_purchase' | 'signin_requested' | 'signed_in';

export function track(event: FunnelEvent) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    (window as unknown as { umami?: { track: (e: string) => void } }).umami?.track(event);
  } catch {
    // Analytics must never break the app.
  }
}
