import { addDays, AppState, computeBudget, Expense, featuresOf, Features, fmt, parseCents, startOfDay } from './budget';
import { activeCategories, categoryById } from './categories';
import { goalProgress } from './goal';
import { streakInfo } from './streak';

/**
 * Understands plain English on the phone itself: no AI service, nothing leaves the device.
 * It logs spending, answers money questions from the app's own numbers, and points to the tool.
 */
export type AskAction = { label: string; href?: string; params?: Record<string, string>; kind?: 'undo' | 'edit' };
export type AskReply = { text: string; actions: AskAction[]; log?: Omit<Expense, 'id'> };

// Words that point to a category, beyond the category names themselves.
export const CATEGORY_WORDS: Record<string, string[]> = {
  food: ['lunch', 'dinner', 'breakfast', 'takeout', 'take out', 'restaurant', 'pizza', 'burger', 'tacos', 'sushi', 'eating out', 'food', 'doordash', 'uber eats', 'mcdonalds', 'chipotle', 'brunch', 'snack'],
  groceries: ['groceries', 'grocery', 'supermarket', 'walmart', 'costco', 'aldi', 'trader joe', 'kroger', 'target run', 'milk', 'eggs'],
  transport: ['gas', 'fuel', 'uber', 'lyft', 'taxi', 'bus', 'train', 'metro', 'subway', 'parking', 'toll', 'transport', 'petrol'],
  coffee: ['coffee', 'starbucks', 'latte', 'cafe', 'espresso', 'tea', 'boba'],
  shopping: ['clothes', 'shoes', 'amazon', 'shopping', 'shirt', 'dress', 'jeans', 'makeup', 'hair', 'nails'],
  fun: ['movie', 'movies', 'cinema', 'concert', 'game', 'games', 'bar', 'drinks', 'party', 'tickets', 'netflix', 'fun', 'club'],
  health: ['pharmacy', 'medicine', 'doctor', 'dentist', 'gym', 'health', 'vitamins', 'prescription'],
  home: ['rent', 'furniture', 'cleaning', 'home', 'hardware', 'ikea', 'repair'],
  giving: ['gift', 'donation', 'church', 'tithe', 'charity', 'giving', 'present'],
};

const TOOLS: { words: string[]; href: string; label: string; say: string; feature?: keyof Features }[] = [
  { words: ['subscription', 'subscriptions', 'cancel'], href: '/audit', label: 'Check subscriptions', say: 'Here is your subscription check. Swipe through and keep only what you use.' },
  { words: ['bill', 'bills', 'rent', 'insurance due', 'yearly bill'], href: '/bills', label: 'Open bills', say: 'Your bills and subscriptions. Yearly ones save a little every paycheck.' },
  { words: ['sinking', 'fund', 'funds', 'christmas', 'save up', 'save for', 'saving for', 'set aside'], href: '/funds', label: 'Open saving for things', say: 'Start a fund and I will put a little away every paycheck.' },
  { words: ['trip', 'travel', 'vacation', 'holiday', 'flight'], href: '/trips', label: 'Plan a trip', say: 'Plan the trip and save for it a little each paycheck.', feature: 'travel' },
  { words: ['debt', 'loan', 'credit card', 'pay off', 'payoff', 'owe'], href: '/debts', label: 'Open debts', say: 'Your debts, highest interest first, with your debt-free date.' },
  { words: ['credit score', 'credit habits', 'utilization'], href: '/credit', label: 'Credit habits', say: 'Five habits that move your credit score.' },
  { words: ['fire', 'retire', 'retirement', 'financial independence', 'work optional'], href: '/fire', label: 'Open FIRE plan', say: 'Your FIRE number and when work becomes optional.', feature: 'investing' },
  { words: ['invest', 'investing', 'crypto', 'bitcoin', 'stock', 'stocks', 'etf', '401k', '401(k)', 'ira', 'portfolio'], href: '/invest', label: 'Open investing', say: 'Your investments, with live crypto prices.', feature: 'investing' },
  { words: ['net worth', 'worth', 'assets'], href: '/networth', label: 'Open net worth', say: 'What you own minus what you owe.' },
  { words: ['emergency', 'cushion', 'rainy day'], href: '/emergency', label: 'Emergency fund', say: 'How many months your emergency fund covers.' },
  { words: ['tax', 'taxes', 'business', 'client', 'clients', 'lead', 'leads', 'customer', 'side hustle'], href: '/business', label: 'Open business', say: 'Your business pipeline, profit and taxes.', feature: 'business' },
  { words: ['partner', 'together', 'couple', 'wife', 'husband', 'girlfriend', 'boyfriend', 'split', 'shared'], href: '/together', label: 'Budget together', say: 'Share spending with your partner and see who owes who.', feature: 'together' },
  { words: ['insurance', 'will', 'protect', 'protection', 'beneficiary'], href: '/protect', label: 'Protection checklist', say: 'The checklist that keeps one bad day from undoing your progress.' },
  { words: ['overtime', 'bonus', 'paycheck was', 'short paycheck', 'pay changes', 'gig', 'tips'], href: '/paycheck', label: 'This paycheck', say: 'Tell me what really came in this paycheck.' },
  { words: ['budget', 'income', 'salary', 'payday', 'pay schedule', 'plan'], href: '/plan', label: 'Open your plan', say: 'Your paycheck, payday and what you pay yourself first.' },
  { words: ['goal', 'goals', '20k', '$20,000'], href: '/goal', label: 'Open your goal', say: 'Your goal and what it needs from each paycheck.' },
  { words: ['category', 'categories'], href: '/categories', label: 'Spending categories', say: 'Add your own categories or hide the ones you do not use.' },
  { words: ['reminder', 'reminders', 'notification', 'notifications'], href: '/notifications', label: 'Reminders', say: 'When and how often I remind you.' },
  { words: ['history', 'past spending', 'all spending', 'transactions'], href: '/history', label: 'See all spending', say: 'Everything you have logged, by day.' },
  { words: ['streak'], href: '/streak', label: 'Your streak', say: 'Your streak and the days you showed up.' },
  { words: ['impulse', 'wait list', 'waiting list', 'wishlist'], href: '/wait', label: 'Waiting list', say: 'Park it for 48 hours and see if you still want it.' },
  { words: ['giving', 'charity', 'donate', 'tithe'], href: '/giving', label: 'Sharing', say: 'Your giving limit for the year.' },
  { words: ['windfall', 'refund', 'tax refund', 'inheritance'], href: '/windfall', label: 'Windfall plan', say: 'Give a windfall a job before it disappears.' },
  { words: ['check in', 'check-in', 'weekly'], href: '/checkin', label: 'Weekly check-in', say: 'Thirty seconds to look back at the week.' },
  { words: ['shortcut', 'shortcuts', 'siri', 'widget'], href: '/shortcuts', label: 'Faster logging', say: 'Log from Siri, the Shortcuts app or your home screen.' },
];

const FEATURE_NAME: Record<keyof Features, string> = { business: 'Business', investing: 'Investing and FIRE', travel: 'Travel', together: 'Budgeting with a partner' };

const AMOUNT = /(?:\$|€|£|¥|₹|r\$|a\$|c\$)?\s?(\d{1,3}(?:[,.]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\s?%)/i;
const has = (t: string, words: string[]) => words.some((w) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i').test(t));

function findAmount(t: string): number | null {
  const m = t.match(AMOUNT);
  if (!m) return null;
  const cents = parseCents(m[2] ? `${m[1]}.${m[2]}` : m[1]);
  return cents > 0 ? cents : null;
}

export function findCategory(t: string): string | null {
  const lower = t.toLowerCase();
  for (const c of activeCategories()) if (c.id !== 'other' && lower.includes(c.label.toLowerCase())) return c.id;
  for (const [id, words] of Object.entries(CATEGORY_WORDS)) if (has(lower, words)) return id;
  return null;
}

/** The thing bought, for the note: "spent 12 on tacos with Sam" -> "Tacos with Sam". */
function findNote(t: string): string {
  const rest = t
    .replace(AMOUNT, ' ')
    .replace(/\b(i|just|spent|spend|paid|pay|bought|buy|got|log|add|for|on|at|a|an|the|dollars?|bucks|today|yesterday|this morning|tonight)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}'& -]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return rest ? rest[0].toUpperCase() + rest.slice(1, 40) : '';
}

export function ask(input: string, state: AppState, now: Date = new Date()): AskReply {
  const t = input.trim();
  const lower = t.toLowerCase();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const b = computeBudget(state, now);
  const features = featuresOf(state.settings);
  const amount = findAmount(t);

  if (!t) return help();

  // How much can I spend?
  if (!amount && /how much (can|do) i (spend|have)|left (today|to spend)|safe to spend|daily number|my number|what can i spend/.test(lower)) {
    return {
      text: b.leftToday >= 0
        ? `${money(b.leftToday)} left today, ${money(Math.max(0, b.leftCycle))} until payday in ${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'}. Spend nothing more and tomorrow is ${money(b.tomorrowAllowance)}.`
        : `You are ${money(-b.leftToday)} over today. Tomorrow adjusts to ${money(b.tomorrowAllowance)}, so it evens out.`,
      actions: [],
    };
  }

  // Can I afford it?
  if (/\bafford\b|\bcan i (buy|get)\b|\bshould i buy\b/.test(lower) || (amount && /\bcan i spend\b/.test(lower))) {
    if (!amount) return { text: 'Tell me the price, like "can I afford a $300 concert ticket?"', actions: [] };
    if (b.leftToday >= amount)
      return { text: `Yes. ${money(amount)} fits in today's number and leaves ${money(b.leftToday - amount)} for today.`, actions: [{ label: 'Log it', href: '/expense', params: { amount: String(amount / 100) } }] };
    if (b.leftCycle >= amount) {
      const days = Math.max(1, b.daysLeft - 1);
      const after = Math.floor((b.leftCycle - amount) / Math.max(1, b.daysLeft));
      return {
        text: `It fits this paycheck, but it is more than today's ${money(Math.max(0, b.leftToday))}. Your daily number would drop to about ${money(after)} for the next ${days} ${days === 1 ? 'day' : 'days'}. Waiting 48 hours first helps you be sure.`,
        actions: [{ label: 'Wait 48 hours', href: '/wait' }, { label: 'Log it anyway', href: '/expense', params: { amount: String(amount / 100) } }],
      };
    }
    return {
      text: `Not this paycheck. You have ${money(Math.max(0, b.leftCycle))} left until payday, ${money(amount - Math.max(0, b.leftCycle))} short. Save for it instead and it will be ready without the stress.`,
      actions: [{ label: 'Save for it', href: '/funds' }, { label: 'Wait 48 hours', href: '/wait' }],
    };
  }

  // How much did I spend on X?
  if (/how much (did|have) i spen[dt]|what did i spend|spent on .* this/.test(lower)) {
    const cat = findCategory(t);
    const list = state.expenses.filter((e) => e.ts >= b.start.getTime() && e.ts < b.end.getTime() && (!cat || e.category === cat));
    const total = list.reduce((s, e) => s + e.amountCents, 0);
    return {
      text: `${money(total)} ${cat ? `on ${categoryById(cat).label.toLowerCase()} ` : ''}this paycheck, across ${list.length} ${list.length === 1 ? 'purchase' : 'purchases'}.`,
      actions: [{ label: 'See insights', href: '/insights' }],
    };
  }

  // How am I doing?
  if (/how am i doing|how('?s| is) it going|summary|overview|am i on track/.test(lower)) {
    const g = goalProgress(state, now);
    const s = streakInfo(state.streak, now);
    const parts = [
      `${money(b.spentCycle)} spent this paycheck, ${money(Math.max(0, b.leftCycle))} left with ${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'} to go.`,
      b.leftCycle < 0 ? 'You are over for this paycheck; keep it tiny until payday.' : b.leftToday >= 0 ? 'You are on track.' : 'Today is over, but the paycheck still has room.',
      g ? `Your goal is ${Math.round(g.pct * 100)}% there.` : '',
      s.current ? `${s.current}-day streak.` : '',
    ].filter(Boolean);
    return { text: parts.join(' '), actions: [{ label: 'See insights', href: '/insights' }] };
  }

  // Spending: an amount and something bought, and no other question.
  const toolHit = TOOLS.find((x) => has(lower, x.words));
  const spendWords = /\b(spent|spend|paid|bought|got|log|add)\b/.test(lower);
  const knownCat = findCategory(t);
  if (amount && (spendWords || knownCat || !toolHit) && !/\?$/.test(t)) {
    const cat = knownCat ?? state.settings.lastCategory;
    const when = /\byesterday\b/.test(lower) ? addDays(startOfDay(now), -1).getTime() + 12 * 3600000 : now.getTime();
    const note = findNote(t);
    const left = b.leftToday - (when >= startOfDay(now).getTime() ? amount : 0);
    return {
      text: `Logged ${money(amount)}${note ? ` for ${note}` : ''} under ${categoryById(cat).label}${when < startOfDay(now).getTime() ? ', yesterday' : ''}. ${left >= 0 ? `${money(left)} left today.` : `That is ${money(-left)} over today; tomorrow adjusts.`}`,
      actions: [{ label: 'Undo', kind: 'undo' }, { label: 'Edit', kind: 'edit' }],
      log: { amountCents: amount, category: cat, note, ts: when },
    };
  }

  // A tool.
  if (toolHit) {
    if (toolHit.feature && !features[toolHit.feature]) {
      return { text: `${FEATURE_NAME[toolHit.feature]} is switched off. Turn it on and I will open it.`, actions: [{ label: 'Choose what I want help with', href: '/features' }] };
    }
    return { text: toolHit.say, actions: [{ label: toolHit.label, href: toolHit.href }] };
  }

  return help(true);
}

export const SUGGESTIONS = ['Spent 12 on lunch', 'How much can I spend today?', 'Can I afford a $300 concert ticket?', 'How am I doing?', 'Save for Christmas', 'Pay off my credit card'];

function help(missed = false): AskReply {
  return {
    text: `${missed ? 'I did not catch that. ' : ''}I can log spending ("spent 12 on lunch"), answer questions ("can I afford a $300 ticket?") and open any tool ("plan a trip", "check my subscriptions").`,
    actions: [],
  };
}
