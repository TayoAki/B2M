import { router } from 'expo-router';
import { useEffect } from 'react';

/**
 * Back from a bank's own app or site during Plaid sign-in (a universal link). Plaid's SDK picks the
 * sign-in back up by itself; this screen only steps out of the way so the bank screen shows again.
 */
export default function PlaidOAuthReturn() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/bank');
  }, []);
  return null;
}
