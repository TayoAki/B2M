import { router } from 'expo-router';

/** Clear the onboarding / scan stack and land on the Sizes tab. */
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/(tabs)');
}
