import * as Haptics from 'expo-haptics';

const safe = (p: Promise<void>) => {
  p.catch(() => {});
};

/** One place for every haptic in the app, so each interaction has a consistent feel. */
export const haptic = {
  /** Moving between options: tabs, chips, toggles. */
  select: () => safe(Haptics.selectionAsync()),
  /** A keypad key. */
  key: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A primary button. */
  press: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Poking the mascot. */
  poke: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  /** Something destructive went through. */
  thud: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  /** Saved, and still inside today's number. */
  success: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Saved, but it pushed today over. */
  warning: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
