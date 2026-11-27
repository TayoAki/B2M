import { addDays, startOfDay } from './budget';
import { MAX_FREEZES, MILESTONES, type StreakState } from './streakData';

export * from './streakData';

export const dayKey = (d: Date | number) => {
  const x = startOfDay(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

export function streakInfo(s: StreakState, now: Date = new Date()) {
  const counted = new Set([...s.days, ...s.frozen]);
  const activeToday = s.days.includes(dayKey(now));
  let d = activeToday ? startOfDay(now) : addDays(startOfDay(now), -1);
  let current = 0;
  while (counted.has(dayKey(d))) {
    current++;
    d = addDays(d, -1);
  }
  const next = MILESTONES.find((m) => m > current) ?? current + 100;
  const prev = [...MILESTONES].reverse().find((m) => m <= current) ?? 0;
  return {
    current,
    activeToday,
    atRisk: !activeToday && current > 0,
    best: Math.max(s.best, current),
    freezes: s.freezes,
    next,
    prev,
    toNext: next - current,
    totalDays: s.days.length,
  };
}

/**
 * Spends freezes on missed days, so one or two quiet days don't break a streak.
 * Runs when the app opens and before any new activity is recorded.
 */
export function settle(s: StreakState, now: Date = new Date()): StreakState {
  const counted = new Set([...s.days, ...s.frozen]);
  const today = startOfDay(now);
  const gap: string[] = [];
  let d = addDays(today, -1);
  while (!counted.has(dayKey(d)) && gap.length <= MAX_FREEZES) {
    gap.push(dayKey(d));
    d = addDays(d, -1);
  }
  // Nothing missed, nothing to protect, or more missed days than freezes.
  if (gap.length === 0 || !counted.has(dayKey(d)) || gap.length > s.freezes) return s;
  return { ...s, frozen: [...s.frozen, ...gap], freezes: s.freezes - gap.length };
}

/** Records today as active. Every seven days in a row earns a freeze. */
export function markActive(s: StreakState, now: Date = new Date()): StreakState {
  const settled = settle(s, now);
  const today = dayKey(now);
  if (settled.days.includes(today)) return settled;
  const next = { ...settled, days: [...settled.days, today] };
  const info = streakInfo(next, now);
  return {
    ...next,
    best: Math.max(next.best, info.current),
    freezes: info.current > 0 && info.current % 7 === 0 ? Math.min(MAX_FREEZES, next.freezes + 1) : next.freezes,
  };
}

/**
 * Logging something dated yesterday also counts yesterday, so backfilling a forgotten
 * purchase keeps the streak. Only yesterday: older backfills don't rewrite history.
 */
export function markActiveFor(s: StreakState, ts: number, now: Date = new Date()): StreakState {
  const yesterday = dayKey(addDays(startOfDay(now), -1));
  const withYesterday = dayKey(ts) === yesterday && !s.days.includes(yesterday) ? { ...s, days: [...s.days, yesterday].sort() } : s;
  return markActive(withYesterday, now);
}
