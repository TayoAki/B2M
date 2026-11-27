import { useEffect } from 'react';
import { cycleBounds } from '../lib/budget';
import { goalPlan } from '../lib/goal';
import { useStore } from '../store';

/**
 * "Keep me on track": once each pay cycle, resets "paid to you first" to what the
 * goal needs from here, up when behind and down when ahead, never past the cap.
 */
export function GoalAutopilot() {
  const { state, ready, applyGoalPlan } = useStore();
  useEffect(() => {
    if (!ready || !state.settings.onboarded) return;
    const g = state.goal;
    if (!g?.autoAdjust || g.kind !== 'save') return;
    const cycle = cycleBounds(new Date(), state.settings.pay).start.getTime();
    if (g.adjustedCycle === cycle) return;
    const plan = goalPlan(state);
    if (!plan) return; // no plan for make goals or goals whose date has passed
    // A finished goal keeps the current amount; there is nothing left to chase.
    applyGoalPlan(plan.done ? state.settings.savingsCents : plan.amount, true);
  }, [state, ready, applyGoalPlan]);
  return null;
}
