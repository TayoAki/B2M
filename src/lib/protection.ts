import type { AppState } from './budget';
import { emergency } from './tools';

export type ProtectItem = {
  id: string;
  group: 'income' | 'stuff' | 'paperwork' | 'identity';
  title: string;
  why: string;
  how: string;
  /** Checked from what the app already knows, when it can tell. */
  auto?: (state: AppState) => boolean;
};

export const PROTECT_GROUPS: { id: ProtectItem['group']; title: string }[] = [
  { id: 'income', title: 'Protect your income' },
  { id: 'stuff', title: 'Protect what you own' },
  { id: 'paperwork', title: 'Paperwork for the people you love' },
  { id: 'identity', title: 'Protect your name' },
];

export const PROTECT_ITEMS: ProtectItem[] = [
  {
    id: 'emergency',
    group: 'income',
    title: 'Three months of costs saved',
    why: 'A job loss or a broken car should be an inconvenience, not a crisis that ends in debt.',
    how: 'Build it a little each paycheck. Your emergency fund tool tracks it.',
    auto: (s) => emergency(s).months >= 3,
  },
  {
    id: 'health',
    group: 'income',
    title: 'Health insurance',
    why: 'Medical bills are one of the biggest causes of debt. One hospital stay can undo years of saving.',
    how: 'Through work, a partner, or your country or state marketplace. Check the yearly maximum you could pay.',
  },
  {
    id: 'disability',
    group: 'income',
    title: 'Disability insurance',
    why: 'Your ability to earn is your biggest asset. This pays part of your income if illness or injury stops you working.',
    how: 'Many jobs include it; check your benefits. Self-employed? Look for a private long-term policy.',
  },
  {
    id: 'life',
    group: 'income',
    title: 'Life insurance, if anyone depends on you',
    why: 'If someone relies on your income, this keeps their life going if you are gone.',
    how: 'Simple term life is usually enough: about 10 to 12 times your yearly income, for the years they depend on you.',
  },
  {
    id: 'property',
    group: 'stuff',
    title: 'Renters or home insurance',
    why: 'Fire, theft or a burst pipe can wipe out everything you own. Renters insurance often costs less than a streaming plan.',
    how: 'Get a quote from two or three insurers. Make sure it covers liability too.',
  },
  {
    id: 'car',
    group: 'stuff',
    title: 'Car insurance that fits',
    why: 'Too little and one accident can follow you for years. Too much and you overpay every month.',
    how: 'Compare quotes once a year. A higher deductible can lower the cost if your emergency fund covers it.',
  },
  {
    id: 'will',
    group: 'paperwork',
    title: 'A will',
    why: 'Without one, the law decides who gets what you built, and who raises your children.',
    how: 'Online will services are affordable for simple situations. A lawyer is worth it for a home, a business or blended families.',
  },
  {
    id: 'beneficiaries',
    group: 'paperwork',
    title: 'Beneficiaries named',
    why: 'Retirement accounts and life insurance go to whoever is named on them, whatever your will says.',
    how: 'Log in to your 401(k), IRA, bank and insurance accounts and check who is listed.',
  },
  {
    id: 'poa',
    group: 'paperwork',
    title: 'Power of attorney and health wishes',
    why: 'If you cannot speak for yourself, someone you trust can make money and medical decisions for you.',
    how: 'Often done together with a will. Tell the people you choose.',
  },
  {
    id: 'documents',
    group: 'paperwork',
    title: 'Someone knows where everything is',
    why: 'Accounts, policies and passwords are no help if nobody can find them.',
    how: 'Keep a list of accounts and policies somewhere safe, and tell one person you trust where it is.',
  },
  {
    id: 'freeze',
    group: 'identity',
    title: 'Credit frozen',
    why: 'A freeze stops anyone opening credit in your name. It is free and does not hurt your score.',
    how: 'In the US, freeze it at Equifax, Experian and TransUnion. Unfreeze it for a few days when you apply for credit.',
  },
  {
    id: 'passwords',
    group: 'identity',
    title: 'Two-step sign-in on money accounts',
    why: 'Most account takeovers start with a reused password.',
    how: 'Turn on two-step sign-in for your bank, email and investment accounts. A password manager helps.',
  },
];

export const NOT_FOR_ME = -1;
const YEAR = 365 * 86400000;

/** Where each item stands: done (and when), not relevant, due for a yearly look, or still to do. */
export function protectionStatus(state: AppState, now: Date = new Date()) {
  const marks = state.tools.protection ?? {};
  const items = PROTECT_ITEMS.map((it) => {
    const mark = marks[it.id];
    const auto = it.auto?.(state) ?? false;
    const status: 'done' | 'skip' | 'review' | 'todo' =
      mark === NOT_FOR_ME ? 'skip' : auto ? 'done' : mark ? (now.getTime() - mark > YEAR ? 'review' : 'done') : 'todo';
    return { ...it, status, doneAt: mark && mark > 0 ? mark : null, auto };
  });
  const counted = items.filter((i) => i.status !== 'skip');
  const done = counted.filter((i) => i.status === 'done').length;
  return { items, done, total: counted.length, next: items.find((i) => i.status === 'todo' || i.status === 'review') ?? null };
}
