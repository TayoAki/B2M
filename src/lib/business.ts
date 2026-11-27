import type { IconName } from './categories';

/** The five tables of business mode, in pipeline order. */
export type Table = 'marketing' | 'sales' | 'onboarding' | 'fulfillment' | 'retention';
/** Where a customer sits. Leads start in sales; marketing holds the spend that brought them in. */
export type CustomerStage = Exclude<Table, 'marketing'> | 'lost';

export type MoneyEntry = { id: string; amountCents: number; ts: number; note: string };
export type Spend = MoneyEntry & { channel: string };
export type Customer = {
  id: string;
  name: string;
  contact: string;
  source: string; // a marketing channel, "Referral", "Word of mouth" or "Other"
  stage: CustomerStage;
  valueCents: number; // what the deal is worth
  notes: string;
  createdAt: number;
  wonAt?: number;
  onboardedAt?: number;
  deliveredAt?: number;
  checkinAt?: number; // next retention check-in
  done: boolean[]; // onboarding checklist, one per business step
  payments: MoneyEntry[];
  costs: MoneyEntry[]; // cost to deliver
};
export type Business = {
  name: string;
  offer: string;
  priceCents: number;
  steps: string[]; // onboarding checklist
  spends: Spend[];
  customers: Customer[];
  createdAt: number;
  readiness?: { health: boolean; backup: boolean };
  /** Share of profit held back for income and self-employment tax, in percent. */
  taxRate?: number;
  taxPaid?: { id: string; amountCents: number; ts: number }[];
};

export const DEFAULT_TAX_RATE = 25;

/** US estimated tax due dates for a tax year: mid April, June and September, then mid January. */
export function taxDates(year: number) {
  return [
    { label: 'Q1', date: new Date(year, 3, 15) },
    { label: 'Q2', date: new Date(year, 5, 15) },
    { label: 'Q3', date: new Date(year, 8, 15) },
    { label: 'Q4', date: new Date(year + 1, 0, 15) },
  ];
}

/**
 * Taxes on this year's profit: what to hold back so far, what is paid, and the next due date.
 * A January payment still belongs to the year before, so it is counted with that year.
 */
export function taxSummary(b: Business, now: Date = new Date()) {
  const rate = (b.taxRate ?? DEFAULT_TAX_RATE) / 100;
  // In the first two weeks of January the Q4 payment for last year is still ahead.
  const year = now.getMonth() === 0 && now.getDate() <= 15 ? now.getFullYear() - 1 : now.getFullYear();
  const from = new Date(year, 0, 1).getTime();
  const to = new Date(year + 1, 0, 1).getTime();
  const profit = businessMetrics(b, from).profit - businessMetrics(b, to).profit; // profit inside the tax year
  const owed = Math.max(0, Math.round(profit * rate));
  const paidUntil = new Date(year + 1, 0, 16).getTime(); // January payments count for the year before
  const paid = (b.taxPaid ?? []).filter((p) => p.ts >= new Date(year, 0, 16).getTime() && p.ts < paidUntil).reduce((t, p) => t + p.amountCents, 0);
  const next = taxDates(year).find((d) => d.date.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) ?? taxDates(year + 1)[0];
  return { year, rate: rate * 100, profit, owed, paid, left: Math.max(0, owed - paid), next };
}

export const TABLES: { id: Table; label: string; icon: IconName; blurb: string }[] = [
  { id: 'marketing', label: 'Marketing', icon: 'megaphone-outline', blurb: 'What you spent to get noticed, and the leads it brought in.' },
  { id: 'sales', label: 'Sales', icon: 'pricetag-outline', blurb: 'Leads you are talking to. Mark them won or lost.' },
  { id: 'onboarding', label: 'Onboarding', icon: 'clipboard-outline', blurb: 'New customers getting set up before the work starts.' },
  { id: 'fulfillment', label: 'Fulfillment', icon: 'construct-outline', blurb: 'Work in progress. Mark it delivered when it is done.' },
  { id: 'retention', label: 'Retention', icon: 'heart-outline', blurb: 'Past customers. Check in, sell again, ask for referrals.' },
];

export const DEFAULT_STEPS = ['Welcome message sent', 'Payment received', 'Start date booked'];
export const CHANNEL_SUGGESTIONS = ['Instagram', 'TikTok', 'Facebook ads', 'Google ads', 'Flyers', 'Events', 'Email'];
export const FREE_SOURCES = ['Referral', 'Word of mouth', 'Other'];

export function newBusiness(name: string, offer: string, priceCents: number): Business {
  return { name, offer, priceCents, steps: DEFAULT_STEPS, spends: [], customers: [], createdAt: Date.now() };
}

const sum = (xs: { amountCents: number }[]) => xs.reduce((s, x) => s + x.amountCents, 0);
/** Channels match regardless of case and stray spaces: "Instagram", "instagram " are one. */
export const channelKey = (c: string) => c.trim().toLowerCase();

/** Everything the summary and the marketing table need, for entries on or after `since`. */
export function businessMetrics(b: Business, since = 0) {
  const inRange = (ts: number) => ts >= since;
  const spends = b.spends.filter((s) => inRange(s.ts));
  const leads = b.customers.filter((c) => inRange(c.createdAt));
  const won = b.customers.filter((c) => c.wonAt !== undefined && inRange(c.wonAt));
  const payments = b.customers.flatMap((c) => c.payments.filter((p) => inRange(p.ts)));
  const costs = b.customers.flatMap((c) => c.costs.filter((p) => inRange(p.ts)));
  const spent = sum(spends);
  const revenue = sum(payments);
  const delivery = sum(costs);
  const leadsWon = leads.filter((c) => c.wonAt !== undefined).length;
  const onboarded = b.customers.filter((c) => c.onboardedAt !== undefined && inRange(c.onboardedAt)).length;
  const delivered = b.customers.filter((c) => c.deliveredAt !== undefined && inRange(c.deliveredAt)).length;

  const channels = new Map<string, { channel: string; spent: number; leads: number; won: number; revenue: number }>();
  const row = (channel: string) => {
    const k = channelKey(channel);
    if (!channels.has(k)) channels.set(k, { channel: channel.trim(), spent: 0, leads: 0, won: 0, revenue: 0 });
    return channels.get(k)!;
  };
  for (const s of spends) row(s.channel).spent += s.amountCents;
  for (const c of leads) {
    const r = row(c.source);
    r.leads++;
    if (c.wonAt !== undefined) r.won++;
  }
  for (const c of b.customers) {
    const v = sum(c.payments.filter((p) => inRange(p.ts)));
    if (v) row(c.source).revenue += v;
  }

  const count = (stage: CustomerStage) => b.customers.filter((c) => c.stage === stage).length;
  return {
    spent,
    revenue,
    delivery,
    profit: revenue - spent - delivery,
    leads: leads.length,
    won: won.length,
    onboarded,
    delivered,
    sales: payments.filter((p) => p.amountCents > 0).length,
    refunds: -sum(payments.filter((p) => p.amountCents < 0)),
    closeRate: leads.length ? leadsWon / leads.length : 0,
    costPerLead: leads.length ? Math.round(spent / leads.length) : 0,
    costPerSale: won.length ? Math.round(spent / won.length) : 0,
    returnPerDollar: spent ? revenue / spent : 0,
    avgSale: (() => {
      const sales = payments.filter((p) => p.amountCents > 0);
      return sales.length ? Math.round(sum(sales) / sales.length) : b.priceCents;
    })(),
    channels: [...channels.values()].sort((a, z) => z.spent + z.revenue - (a.spent + a.revenue)),
    stages: {
      marketing: channels.size,
      sales: count('sales'),
      onboarding: count('onboarding'),
      fulfillment: count('fulfillment'),
      retention: count('retention'),
      lost: count('lost'),
    } as Record<Table | 'lost', number>,
  };
}

export const lifetimeValue = (c: Customer) => sum(c.payments);

/** Moves a customer to a stage and stamps the time it happened. */
export function moveCustomer(c: Customer, stage: CustomerStage, now = Date.now()): Customer {
  const next: Customer = { ...c, stage };
  if (stage === 'onboarding' && c.wonAt === undefined) next.wonAt = now;
  if (stage === 'fulfillment' && c.onboardedAt === undefined) next.onboardedAt = now;
  if (stage === 'retention') {
    next.deliveredAt = now;
    next.checkinAt = now + 30 * 86400000;
  }
  return next;
}

export type ReadinessItem = {
  id: string;
  title: string;
  detail: string;
  passed: boolean;
  progress?: number; // 0..1 for measured items
  manual?: 'health' | 'backup';
};

/**
 * "Ready to go full-time?" Before leaving a job, check revenue consistency,
 * recurring costs, health coverage and how clients find you.
 * `monthlyNeed` is your cost of living per month; `cushionDays` is how long savings would last.
 */
export function readiness(
  b: Business,
  opts: { now: number; monthlyNeed: number; cushionDays: number; money: (c: number) => string },
): ReadinessItem[] {
  const { now, monthlyNeed, cushionDays, money } = opts;
  const month = 30 * 86400000;
  const windows = [2, 1, 0].map((i) => {
    const from = now - (i + 1) * month;
    const to = now - i * month;
    const inW = (ts: number) => ts >= from && ts < to;
    const revenue = b.customers.flatMap((c) => c.payments).filter((p) => inW(p.ts)).reduce((s, p) => s + p.amountCents, 0);
    const spent = b.spends.filter((s) => inW(s.ts)).reduce((s, x) => s + x.amountCents, 0);
    const delivery = b.customers.flatMap((c) => c.costs).filter((p) => inW(p.ts)).reduce((s, p) => s + p.amountCents, 0);
    const leads = b.customers.filter((c) => inW(c.createdAt)).length;
    return { revenue, profit: revenue - spent - delivery, leads };
  });
  const avgProfit = Math.round(windows.reduce((s, w) => s + w.profit, 0) / 3);
  const avgRevenue = windows.reduce((s, w) => s + w.revenue, 0) / 3;
  const steady = avgRevenue > 0 && windows.every((w) => w.revenue >= avgRevenue * 0.8);
  const leadsPerMonth = windows.reduce((s, w) => s + w.leads, 0) / 3;
  const allPayments = b.customers.flatMap((c) => c.payments.filter((p) => p.amountCents > 0).map((p, i) => ({ ...p, repeat: i > 0 })));
  const total = allPayments.reduce((s, p) => s + p.amountCents, 0);
  const repeatShare = total ? allPayments.filter((p) => p.repeat).reduce((s, p) => s + p.amountCents, 0) / total : 0;
  const r = b.readiness ?? { health: false, backup: false };
  return [
    {
      id: 'covers',
      title: 'Profit covers your life',
      detail: `${money(Math.max(0, avgProfit))} profit a month on average, against ${money(monthlyNeed)} you need to live.`,
      passed: monthlyNeed > 0 && avgProfit >= monthlyNeed,
      progress: monthlyNeed > 0 ? Math.max(0, Math.min(1, avgProfit / monthlyNeed)) : 0,
    },
    {
      id: 'steady',
      title: 'Three steady months',
      detail: `Revenue ${windows.map((w) => money(w.revenue)).join(', ')} over the last three months. Each needs to be close to the average.`,
      passed: steady,
      progress: avgRevenue > 0 ? Math.min(1, Math.min(...windows.map((w) => w.revenue)) / (avgRevenue * 0.8)) : 0,
    },
    {
      id: 'cushion',
      title: 'Six months of cushion',
      detail:
        cushionDays > 0
          ? `Your savings would cover about ${cushionDays} days. Aim for 180 before you leave a paycheck.`
          : 'Add the savings you already have in Settings, under Paycheck and payday. Aim for 180 days before you leave a paycheck.',
      passed: cushionDays >= 180,
      progress: Math.min(1, cushionDays / 180),
    },
    {
      id: 'clients',
      title: 'Customers keep finding you',
      detail: `${leadsPerMonth.toFixed(1)} new leads a month, and ${Math.round(repeatShare * 100)}% of revenue from repeat customers.`,
      passed: leadsPerMonth >= 4 || repeatShare >= 0.3,
      progress: Math.min(1, Math.max(leadsPerMonth / 4, repeatShare / 0.3)),
    },
    {
      id: 'health',
      title: 'Health coverage sorted',
      detail: 'Your job may cover this today. Know what you will use instead and what it costs.',
      passed: r.health,
      manual: 'health',
    },
    {
      id: 'backup',
      title: 'A plan B',
      detail: 'Part-time or contract work you could pick up if a month comes in short.',
      passed: r.backup,
      manual: 'backup',
    },
  ];
}
