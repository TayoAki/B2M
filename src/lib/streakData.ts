/** Days you showed up: logged spending, said you spent nothing, or did the weekly check-in. */
export type StreakState = {
  days: string[]; // YYYY-MM-DD of active days
  frozen: string[]; // missed days covered by a streak freeze
  freezes: number; // freezes in the bank, at most MAX_FREEZES
  best: number;
  celebrated: number; // last milestone shown
};

export const DEFAULT_STREAK: StreakState = { days: [], frozen: [], freezes: 0, best: 0, celebrated: 0 };
export const MAX_FREEZES = 2;
export const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];

