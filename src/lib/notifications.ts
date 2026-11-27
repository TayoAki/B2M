import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import type { Planned } from './notify';

/** Local reminders run on iOS and Android. The web preview shows the plan but cannot deliver them. */
export const notificationsSupported = Platform.OS !== 'web';
const CHANNEL = 'reminders';

if (notificationsSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function permissionStatus(): Promise<Permission> {
  if (!notificationsSupported) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/** Shows the system prompt. Call only after the in-app ask, so people know why. */
export async function askPermission(): Promise<Permission> {
  if (!notificationsSupported) return 'unsupported';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Reminders',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#C8F169',
    });
  }
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export const openSystemSettings = () => Linking.openSettings().catch(() => {});

/** Replaces everything scheduled with the new plan. */
export async function applyPlan(plan: Planned[]) {
  if (!notificationsSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const n of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body, data: { url: n.url }, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.date, channelId: CHANNEL },
    });
  }
}

export async function cancelAll() {
  if (notificationsSupported) await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function sendTest(body: string) {
  if (!notificationsSupported) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Nia', body, data: { url: '/streak' }, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL },
  });
}
