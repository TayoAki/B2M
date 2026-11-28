import { addDays, AppState, computeBudget, fmt, nextDue, nextPaydays, startOfDay, weekSummary } from './budget';
import type { Intensity } from './notifyData';
import { streakInfo } from './streak';

export * from './notifyData';

/** Most important first, used when a day has more than the limit. */
const PRIORITY = ['danger', 'last', 'remind', 'bill', 'payday', 'checkin', 'wait', 'morning', 'comeback', 'lunch'];

export type Planned = { id: string; date: Date; title: string; body: string; url: string };

const at = (d: Date, h: number, m = 0) => {
  const x = startOfDay(d);
  x.setHours(h, m, 0, 0);
  return x;
};
const pick = <T,>(list: T[], seed: number) => list[Math.abs(seed) % list.length];

/** Daily reminder lines, in Nia's voice, from polite to persistent. */
function reminderLine(intensity: Intensity, n: number, seed: number, exact: boolean) {
  // Only today's count is certain; later reminders can't know whether the streak survived.
  const streak = exact ? (n > 0 ? `your ${n}-day streak` : 'a new streak') : 'your streak';
  const gentle = [
    `Got a sec? Log today and keep ${streak} going.`,
    'Anything spent today? Ten seconds to log it.',
    'Quick check: did you buy anything today?',
  ];
  const normal = [
    `Did you buy anything today? Log it and keep ${streak}.`,
    'Your number for tomorrow depends on today. Log it now.',
    "Ten seconds. That's all I need. Log today's spending.",
    "Spent nothing? Tap 'No spending today' and you're done.",
  ];
  const relentless = [
    `I can't see your money from here. Log today before ${streak} slips.`,
    'Your future self called. She wants you to log today.',
    'You opened three other apps today. Open me.',
    `Money does not track itself. Neither does ${streak}.`,
    "I'm not mad. I'm just waiting for you to log today.",
  ];
  return pick(intensity === 'gentle' ? gentle : intensity === 'normal' ? normal : relentless, seed);
}

const COMEBACK: { days: number; body: string }[] = [
  { days: 2, body: "Haven't seen you in two days. Your money still moves when you don't look." },
  { days: 3, body: 'Three days. Nia is starting to worry about your daily number.' },
  { days: 5, body: 'Your spending did not stop just because the logging did. One tap to catch up.' },
  { days: 7, body: 'It has been a week. Start a new streak today, it only takes one log.' },
  { days: 14, body: "These reminders don't seem to be working. I'll stop sending them for now." },
];

/** Every notification for the next week, worked out from the current state. Cancelled and rebuilt on each change. */
export function planNotifications(state: AppState, now: Date = new Date()): Planned[] {
  const p = state.notify;
  if (!p.enabled || !state.settings.onboarded) return [];
  const out: Planned[] = [];
  const add = (x: Planned) => {
    if (x.date.getTime() > now.getTime() + 60000) out.push(x);
  };
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const s = streakInfo(state.streak, now);
  const lastActive = state.streak.days.length ? new Date(state.streak.days[state.streak.days.length - 1] + 'T12:00:00') : now;
  const quietDays = Math.floor((startOfDay(now).getTime() - startOfDay(lastActive).getTime()) / 86400000);
  const goneQuiet = quietDays >= 2;

  for (let d = 0; d < 7; d++) {
    const day = addDays(startOfDay(now), d);
    // The streak waiting to be extended on day d, if they keep showing up until then.
    const n = d === 0 ? s.current : s.activeToday ? s.current + d - 1 : s.current + d;
    const skipToday = d === 0 && s.activeToday;

    if (p.morning && d >= 1 && !goneQuiet) {
      const b = computeBudget(state, day);
      add({
        id: `morning-${d}`,
        date: at(day, 8, 30),
        title: 'Your number is ready',
        body: d === 1 ? `About ${money(Math.max(0, b.allowanceToday))} to spend today. Have a good one.` : 'Tap to see what you can spend today.',
        url: '/',
      });
    }

    if (p.streak && !skipToday && !goneQuiet) {
      add({ id: `remind-${d}`, date: at(day, p.hour, p.minute), title: 'Nia', body: reminderLine(p.intensity, n, d + n, d === 0), url: '/' });
      if (p.intensity !== 'gentle' && n > 0) {
        add({
          id: `danger-${d}`,
          date: at(day, Math.min(22, p.hour + 2), p.hour + 2 >= 22 ? 0 : p.minute),
          title: d === 0 ? `${n}-day streak at risk` : 'Your streak is at risk',
          body: `Your streak ends at midnight. Log something, or tap 'No spending today'.`,
          url: '/streak',
        });
      }
      if (p.intensity === 'relentless') {
        add({ id: `lunch-${d}`, date: at(day, 12, 30), title: 'Lunch check', body: 'Bought lunch? Log it while you remember.', url: '/expense' });
        if (n > 0) {
          add({
            id: `last-${d}`,
            date: at(day, 22, 30),
            title: 'Last call',
            body: d === 0 ? `${n} days on the line. Don't make me start over.` : "Your streak is on the line. Don't make me start over.",
            url: '/streak',
          });
        }
      }
    }

    if (p.checkin && day.getDay() === 5 && !(d === 0 && weekSummary(state, now).done)) {
      add({ id: `checkin-${d}`, date: at(day, 18, 30), title: 'Friday check-in', body: 'Thirty seconds to look back at your week.', url: '/checkin' });
    }

    if (p.bills) {
      for (const bill of state.bills) {
        const due = nextDue(bill, addDays(day, 1));
        if (due.getTime() === addDays(day, 1).getTime()) {
          add({
            id: `bill-${bill.id}-${d}`,
            date: at(day, 18, 0),
            title: `${bill.name} is due tomorrow`,
            body: `${money(bill.amountCents)} comes out tomorrow. It's already taken care of.`,
            url: '/bills',
          });
        }
      }
    }
  }

  if (state.goal?.autoAdjust && state.goal.kind === 'save') {
    for (const day of nextPaydays(now, state.settings.pay, 2)) {
      add({
        id: `payday-${day.getTime()}`,
        date: at(day, 9, 0),
        title: "It's payday",
        body: 'Open Leftover and I will check your goal plan for this paycheck.',
        url: '/goal',
      });
    }
  }

  if (p.wait) {
    for (const w of state.wishlist.filter((x) => x.status === 'waiting')) {
      add({
        id: `wait-${w.id}`,
        date: new Date(w.addedAt + w.waitHours * 3600000),
        title: 'Time to decide',
        body: `You waited on ${w.name} (${money(w.amountCents)}). Still want it?`,
        url: '/wait',
      });
    }
  }

  if (p.comeback) {
    // While someone is active the daily reminders cover the week, so come-back nudges start after them.
    const after = addDays(startOfDay(now), 7);
    for (const c of COMEBACK) {
      const when = at(addDays(startOfDay(lastActive), c.days), p.hour, p.minute);
      if (!goneQuiet && when < after) continue;
      add({ id: `comeback-${c.days}`, date: when, title: 'Nia', body: c.body, url: '/' });
    }
  }

  // Quiet hours, then a daily limit that keeps the most important ones.
  const quietFrom = p.quiet === 'off' ? 24 : Number(p.quiet);
  const inQuiet = (x: Planned) => x.date.getHours() >= quietFrom || x.date.getHours() < 8;
  const limit = { gentle: 2, normal: 3, relentless: 5 }[p.intensity];
  const rank = (x: Planned) => PRIORITY.findIndex((k) => x.id.startsWith(k));
  const byDay = new Map<string, Planned[]>();
  for (const x of out.filter((x) => !inQuiet(x))) {
    const k = x.date.toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), x]);
  }
  const kept = [...byDay.values()].flatMap((list) => list.sort((a, z) => rank(a) - rank(z)).slice(0, limit));
  // iOS keeps at most 64 pending notifications; keep the soonest.
  return kept.sort((a, z) => a.date.getTime() - z.date.getTime()).slice(0, 60);
}
