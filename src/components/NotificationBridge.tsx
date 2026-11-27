import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { planNotifications } from '../lib/notify';
import { applyPlan, cancelAll, notificationsSupported, permissionStatus } from '../lib/notifications';
import { useStore } from '../store';

/**
 * Keeps scheduled reminders in step with the app. Every change (a logged expense,
 * a new streak day, a settings tweak) rebuilds the plan, so reminders for a day
 * you already showed up disappear.
 */
export function NotificationBridge() {
  const { state, ready } = useStore();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!ready || !notificationsSupported) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        if (!state.notify.enabled || (await permissionStatus()) !== 'granted') {
          await cancelAll();
          return;
        }
        await applyPlan(planNotifications(state));
      } catch {
        // Scheduling is best effort; the app works the same without it.
      }
    }, 1200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state, ready]);

  // Tapping a notification opens the screen it is about, including when it launched the app.
  useEffect(() => {
    if (!ready || !notificationsSupported) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string' && url !== '/') router.push(url as Href);
      // Clear it so the same tap does not reopen the screen on the next launch.
      if (r) Notifications.clearLastNotificationResponseAsync().catch(() => {});
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [ready]);

  return null;
}
