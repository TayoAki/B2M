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
};

export const INTENSITY: Record<Intensity, { label: string; body: string }> = {
  gentle: { label: 'Gentle', body: 'One reminder a day, only if you have not logged.' },
  normal: { label: 'Normal', body: 'A reminder, then a nudge two hours later if your streak is at risk.' },
  relentless: { label: 'Relentless', body: 'Lunch, evening, a late nudge and a last call. Nia will not let it go.' },
};

