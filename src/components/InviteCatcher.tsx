import { useLinkingURL } from 'expo-linking';
import { useEffect } from 'react';
import { useStore } from '../store';

/**
 * Remembers a shared-budget invite from a link, so it survives onboarding: someone new is sent
 * through setup first, then Today offers to join.
 */
export function InviteCatcher() {
  const url = useLinkingURL();
  const { state, updateSettings } = useStore();
  const code = url && /together/.test(url) ? (url.match(/[?&]code=([A-Za-z0-9_-]{40,})/)?.[1] ?? null) : null;
  const pending = state.settings.pendingInvite;
  const inHousehold = !!state.household;
  useEffect(() => {
    if (code && !inHousehold && pending !== code) updateSettings({ pendingInvite: code });
  }, [code, inHousehold, pending, updateSettings]);
  return null;
}
