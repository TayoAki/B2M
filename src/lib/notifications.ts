// Push notifications (order updates, offers) and on-phone reminders.
// Docs: docs.expo.dev/versions/v58.0.0/sdk/notifications
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { reportOpened } from './shop';

/** Notifications need the phone app; the web test build cannot receive them. */
export const notificationsSupported = Platform.OS !== 'web';

if (notificationsSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

// Re-exported through several `export *` layers that the import lint rule cannot follow;
// TypeScript resolves it, and it is part of the documented API.
// eslint-disable-next-line import/namespace
const Importance = Notifications.AndroidImportance;

export type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function permission(): Promise<Permission> {
  if (!notificationsSupported) return 'unsupported';
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/** Shows the system prompt. Call only after the person has chosen to turn notifications on. */
export async function askPermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  if (Platform.OS === 'android') {
    // Android needs channels before it will show the prompt; one per kind lets people mute them separately.
    await Notifications.setNotificationChannelAsync('orders', { name: 'Order updates', importance: Importance.HIGH });
    await Notifications.setNotificationChannelAsync('reminders', { name: 'Reminders', importance: Importance.DEFAULT });
    await Notifications.setNotificationChannelAsync('offers', { name: 'New arrivals and offers', importance: Importance.DEFAULT });
  }
  const p = await Notifications.requestPermissionsAsync();
  return p.granted;
}

/**
 * This phone's Expo push token, or null. Needs the EAS project ID that `eas init` writes
 * into app.json; without it, on-phone reminders still work but pushes cannot be sent.
 */
export async function pushToken(): Promise<string | null> {
  if (!notificationsSupported) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

const DAY = 24 * 60 * 60 * 1000;

async function schedule(identifier: string, at: number, title: string, body: string, url: string) {
  if (!notificationsSupported || (await permission()) !== 'granted') return;
  await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title, body, data: { url } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'reminders' },
  }).catch(() => {});
}

export async function cancel(identifier: string) {
  if (notificationsSupported) await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
}

export async function cancelAll() {
  if (notificationsSupported) await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}

/** Bodies change; a scan more than six months old is worth redoing before buying. */
export const remindRemeasure = () =>
  schedule('remeasure', Date.now() + 182 * DAY, 'Time to re-measure', 'It has been six months since your scan. A new one takes a minute and keeps your sizes right.', '/scan/prep');

export const remindFinishDesign = () =>
  schedule('finish-design', Date.now() + DAY, 'Your suit design is waiting', 'Pick up where you left off and save it to share with your tailor.', '/(tabs)/build');

/** Opens the right screen when someone taps a notification. */
export function openFromNotification(data: Record<string, unknown> | undefined, installId?: string) {
  if (!data) return;
  if (installId && typeof data.campaignId === 'string') reportOpened(installId, data.campaignId);
  if (typeof data.url === 'string' && data.url.startsWith('/')) router.push(data.url as never);
  else if (typeof data.link === 'string' && data.link.startsWith('https://')) WebBrowser.openBrowserAsync(data.link).catch(() => {});
}

export function listenForTaps(installId: string): () => void {
  if (!notificationsSupported) return () => {};
  // A tap that launched the app from closed.
  Notifications.getLastNotificationResponseAsync()
    .then((r) => r && openFromNotification(r.notification.request.content.data as Record<string, unknown>, installId))
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) =>
    openFromNotification(r.notification.request.content.data as Record<string, unknown>, installId),
  );
  return () => sub.remove();
}
