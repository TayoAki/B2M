import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { parseCents } from '../src/lib/budget';
import * as B from './budget';
import { addPendingExpense, getRow } from './db';
import { balances } from './plaid';

/**
 * The MCP server people connect Claude, ChatGPT and other AI apps to. Every tool reads the
 * signed-in person's own synced budget. Logging spending only works after they switch it on
 * in the app (Settings > Connect your AI).
 */

const text = (body: unknown) => ({ content: [{ type: 'text' as const, text: typeof body === 'string' ? body : JSON.stringify(body, null, 1) }] });
const fail = (msg: string) => ({ ...text(msg), isError: true });

const NO_BUDGET =
  'This Leftover account has no budget synced yet. Ask the person to open the Leftover app on their phone, signed in with this same email, so it can sync.';

type Ctx = { userId: string; clientName: string };

async function withBudget<T>(ctx: Ctx, fn: (state: ReturnType<typeof B.load>, tz: string) => T) {
  const row = await getRow(ctx.userId);
  if (!row) return null;
  return B.inTz(row.tz, () => fn(B.load(row.state), row.tz));
}

const READ = { readOnlyHint: true, openWorldHint: false } as const;

function build(ctx: Ctx) {
  const server = new McpServer(
    { name: 'leftover', title: 'Leftover', version: '1.0.0' },
    {
      instructions:
        "Leftover is the person's paycheck budget app. Its main number is what they can safely spend today: their paycheck minus bills, savings and saving-ahead, split over the days until payday, re-balanced every morning. Use these tools to answer questions about their money with their real numbers. Amounts are already formatted in their currency. Never make up figures; if a tool returns nothing, say so. Be encouraging, never shaming.",
    },
  );

  const read = (name: string, title: string, description: string, run: (s: ReturnType<typeof B.load>) => unknown) =>
    server.registerTool(name, { title, description, annotations: { ...READ, title } }, async () => {
      const out = await withBudget(ctx, (s) => run(s));
      return out === null ? fail(NO_BUDGET) : text(out);
    });

  read(
    'get_today',
    'Today and this paycheck',
    "What the person can spend today, what is left until payday, when payday is, bills still due before it, and their streak. Start here for 'how am I doing' or 'how much can I spend'.",
    (s) => B.today(s),
  );

  server.registerTool(
    'can_i_afford',
    {
      title: 'Can I afford it?',
      description: "Checks a purchase against today's number and what is left until payday. Give the price in the person's currency.",
      inputSchema: z.object({
        amount: z.number().positive().max(10_000_000).describe('Price, e.g. 49.99'),
        item: z.string().max(80).optional().describe('What it is, e.g. "concert ticket"'),
      }),
      annotations: { ...READ, title: 'Can I afford it?' },
    },
    async ({ amount, item }) => {
      const out = await withBudget(ctx, (s) => B.afford(s, Math.round(amount * 100), item ?? ''));
      return out === null ? fail(NO_BUDGET) : text(out);
    },
  );

  server.registerTool(
    'list_spending',
    {
      title: 'Recent spending',
      description: 'Purchases the person logged, newest first. Optionally only one category (use an id from list_categories).',
      inputSchema: z.object({
        days: z.number().int().min(1).max(366).default(30).describe('How many days back, including today'),
        category: z.string().max(40).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      }),
      annotations: { ...READ, title: 'Recent spending' },
    },
    async ({ days, category, limit }) => {
      const out = await withBudget(ctx, (s) => B.spending(s, { days, category: category ? B.pickCategory(s, category) : undefined, limit }));
      return out === null ? fail(NO_BUDGET) : text(out);
    },
  );

  server.registerTool(
    'spending_by_category',
    {
      title: 'Spending by category',
      description: 'Totals per category for a period, biggest first.',
      inputSchema: z.object({ period: z.enum(['this_paycheck', 'last_paycheck', 'last_30_days', 'this_month']).default('this_paycheck') }),
      annotations: { ...READ, title: 'Spending by category' },
    },
    async ({ period }) => {
      const out = await withBudget(ctx, (s) => B.byCategory(s, period));
      return out === null ? fail(NO_BUDGET) : text(out);
    },
  );

  server.registerTool(
    'list_bills',
    {
      title: 'Bills and subscriptions',
      description: 'Every bill, subscription and debt payment with how often it repeats, plus the ones due in the next few days.',
      inputSchema: z.object({ days: z.number().int().min(1).max(366).default(30).describe('Show bills due within this many days') }),
      annotations: { ...READ, title: 'Bills and subscriptions' },
    },
    async ({ days }) => {
      const out = await withBudget(ctx, (s) => B.bills(s, days));
      return out === null ? fail(NO_BUDGET) : text(out);
    },
  );

  read('get_savings', 'Goals and savings', 'The savings goal, emergency fund, saving-ahead funds (for things like Christmas or car repairs) and upcoming trips.', (s) => B.savings(s));
  read('get_debts', 'Debts', 'Each debt with its balance, interest rate and payment, highest interest first, and the debt-free date.', (s) => B.debts(s));
  read('get_net_worth', 'Net worth', 'What the person owns minus what they owe, with the breakdown.', (s) => B.worth(s));
  read('get_investments', 'Investments and FIRE', 'Investment holdings and value, and the FIRE plan if they set one up.', (s) =>
    B.features(s).investing ? B.investments(s) : 'Investing is switched off in this person\'s Leftover app.',
  );
  read('get_business', 'Business', 'Side business revenue, profit, pipeline and the tax to set aside.', (s) =>
    B.features(s).business ? (B.business(s) ?? 'No business set up in Leftover.') : 'Business is switched off in this person\'s Leftover app.',
  );
  server.registerTool(
    'get_bank_balances',
    { title: 'Bank balances', description: 'Balances of the bank and card accounts the person connected in Leftover, as of the last sync.', annotations: { ...READ, title: 'Bank balances' } },
    async () => {
      const rows = await balances(ctx.userId);
      if (!rows.length) return text('No bank accounts are connected in Leftover. The person can connect one in the app: Settings, Connect your bank.');
      const m = (c: string | number | null, cur: string | null) => (c === null ? undefined : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD' }).format(Number(c) / 100));
      return text(
        rows.map((a) => ({
          bank: a.institution,
          account: `${a.name}${a.mask ? ` ••${a.mask}` : ''}`,
          type: a.subtype || a.type,
          current: m(a.current_cents, a.currency),
          available: m(a.available_cents, a.currency),
          as_of: new Date(a.updated_at).toISOString().slice(0, 10),
          note: a.type === 'credit' ? 'For a credit card, current is what is owed.' : undefined,
        })),
      );
    },
  );
  read('list_categories', 'Spending categories', 'The categories this person uses, with ids for log_spending and list_spending.', () => B.categoryList());

  server.registerTool(
    'log_spending',
    {
      title: 'Log spending',
      description:
        "Adds a purchase to the person's budget, as if they typed it in the app. Only when they clearly asked you to log it. It works only if they turned on 'Let AI log spending' in the app; otherwise it says how to.",
      inputSchema: z.object({
        amount: z.union([z.number(), z.string()]).describe('What they spent, e.g. 12.50'),
        note: z.string().max(60).describe('What it was, e.g. "Lunch with Sam"'),
        category: z.string().max(40).optional().describe('A category id or name from list_categories'),
        when: z.enum(['today', 'yesterday']).default('today'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, title: 'Log spending' },
    },
    async ({ amount, note, category, when }) => {
      const row = await getRow(ctx.userId);
      if (!row) return fail(NO_BUDGET);
      if (!row.ai_write)
        return fail("Logging from an AI is off for this account. The person can turn it on in the Leftover app: Settings, Connect your AI, 'Let AI log spending'. Until then, tell them to log it in the app.");
      const cents = typeof amount === 'number' ? Math.round(amount * 100) : parseCents(String(amount));
      if (!cents || cents <= 0 || cents > 100_000_000) return fail('That amount does not look right. Give it like 12.50.');
      const result = B.inTz(row.tz, () => {
        const state = B.load(row.state);
        const now = new Date();
        const ts = when === 'yesterday' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).getTime() : now.getTime();
        const e = B.newExpense(state, cents, note, category, ts);
        return { e, state };
      });
      await addPendingExpense(ctx.userId, result.e, ctx.clientName);
      const after = await withBudget(ctx, (s) => B.today(s));
      return text({
        logged: { amount: B.money(result.state)(cents), note: result.e.note, category: B.categoryList().find((c) => c.id === result.e.category)?.label, when },
        left_today_now: after?.left_today,
        note: 'It shows up on their phone next time Leftover opens, where they can edit or delete it.',
      });
    },
  );

  return server;
}

/** One handler; each request gets a fresh server bound to the person who sent it. */
export const mcpHandler = createMcpHandler(({ authInfo }) => {
  const userId = String(authInfo?.extra?.userId ?? '');
  return build({ userId, clientName: String(authInfo?.extra?.clientName ?? authInfo?.clientId ?? 'AI') });
});
