export type Intensity = 'gentle' | 'normal' | 'relentless';
export type NotifyPrefs = {
  enabled: boolean;
  asked: boolean; // shown the soft ask at least once
  intensity: Intensity;
  hour: number; // daily reminder time
  minute: number;
  morning: boolean;
  streak: boolean;
  bills: boolean;
  checkin: boolean;
  wait: boolean;
  comeback: boolean;
  quiet: 'off' | '22' | '23'; // no notifications from this hour until 8 AM
};

export const DEFAULT_NOTIFY: NotifyPrefs = {
  enabled: false,
  asked: false,
  intensity: 'normal',
  hour: 20,
  minute: 0,
  morning: true,
  streak: true,
  bills: true,
  checkin: true,
  wait: true,
  comeback: true,
  quiet: '23',
};

export const INTENSITY: Record<Intensity, { label: string; body: string }> = {
  gentle: { label: 'Gentle', body: 'One reminder a day, only if you have not logged. At most 2 notifications a day.' },
  normal: { label: 'Normal', body: 'A reminder, then a nudge two hours later if your streak is at risk. At most 3 a day.' },
  relentless: { label: 'Relentless', body: 'Lunch, evening, a late nudge and a last call. Nia will not let it go. At most 5 a day.' },
};

