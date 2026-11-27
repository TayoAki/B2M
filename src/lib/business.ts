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
};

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
    if (!channels.has(channel)) channels.set(channel, { channel, spent: 0, leads: 0, won: 0, revenue: 0 });
    return channels.get(channel)!;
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
    sales: payments.length,
    closeRate: leads.length ? leadsWon / leads.length : 0,
    costPerLead: leads.length ? Math.round(spent / leads.length) : 0,
    costPerSale: won.length ? Math.round(spent / won.length) : 0,
    returnPerDollar: spent ? revenue / spent : 0,
    avgSale: payments.length ? Math.round(revenue / payments.length) : b.priceCents,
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
