import { useEffect } from 'react';
import { computeBudget, fmt } from '../lib/budget';
import { streakInfo } from '../lib/streak';
import { useStore } from '../store';

/**
 * Keeps the home screen widget current: whenever today's number or the streak changes, the app
 * sends the widget fresh text. Loaded lazily, so Expo Go (which has no widget support) is unaffected.
 */
export function WidgetBridge() {
  const { state, ready } = useStore();
  const b = computeBudget(state);
  const s = streakInfo(state.streak);
  const over = b.leftToday < 0;
  const left = fmt(Math.abs(b.leftToday), state.settings.currency, { trim: true });
  const label = b.shortfall > 0 ? 'Short this paycheck' : over ? 'Over today' : 'Left today';
  const sub = b.daysLeft <= 1 ? 'Payday tomorrow' : `Payday in ${b.daysLeft} days`;
  const streak = s.current;
  const onboarded = state.settings.onboarded;

  useEffect(() => {
    if (!ready || !onboarded) return;
    import('../widgets/TodayWidget')
      .then((m) => m.default.updateSnapshot({ left, label, sub, streak, over }))
      .catch(() => {
        // No widget support here (Expo Go, or an older iOS): nothing to update.
      });
  }, [ready, onboarded, left, label, sub, streak, over]);
  return null;
}
