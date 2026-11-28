import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import * as B from './budget';
import { getRow, pool } from './db';

/**
 * Personalised insights from Nia: Claude reads a summary of the person's own budget (the same
 * numbers the app shows) and writes a few short, specific observations with one next step each.
 * Only for people who turned it on. Cached, so it runs at most a few times a day per person.
 */
export const insightsReady = () => Boolean(process.env.ANTHROPIC_API_KEY && pool);
const MODEL = 'claude-opus-5-5';
const FRESH_MS = 6 * 3600 * 1000; // reuse for 6 hours unless the person asks again
const MAX_PER_DAY = 6;

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic());

/** Screens an insight may point to, so a link always opens something real. */
const LINKS = ['/funds', '/bills', '/debts', '/goal', '/wait', '/audit', '/plan', '/emergency', '/insights', '/history', '/trips', '/networth'] as const;

const InsightSchema = z.object({
  headline: z.string().describe('One short sentence, under 90 characters, on how this paycheck is going.'),
  insights: z
    .array(
      z.object({
        kind: z.enum(['win', 'watch', 'tip']).describe('win: something going well; watch: a risk worth a look; tip: one practical idea'),
        title: z.string().describe('Under 50 characters.'),
        body: z.string().describe('One or two sentences, under 220 characters, with the real numbers.'),
        action: z
          .object({ label: z.string().describe('2-4 words, e.g. "Review subscriptions"'), href: z.enum(LINKS) })
          .nullable()
          .describe('The one screen in the app that helps act on it, or null.'),
      }),
    )
    .describe('Two to four insights, most useful first.'),
});
export type Insights = z.infer<typeof InsightSchema> & { generatedAt: string };

const SYSTEM = `You are Nia, the friendly guide in Leftover, a paycheck budgeting app. Leftover's main number is what the person can safely spend today: their paycheck minus bills, savings and money put away for later, split over the days until payday.

You will get a JSON summary of one person's budget. Write a few short insights for their Insights screen.

How to write them:
- Use only numbers that are in the summary. Never estimate or invent figures, merchants or dates.
- Be specific: name the category, the amount, the bill, the date.
- Be warm and encouraging, never shaming. Point out what is going well, not only problems.
- Plain words a teenager would understand. No jargon, no exclamation marks in every sentence.
- Practical next steps only. Do not recommend specific investments, financial products or companies, and do not give tax or legal advice.
- If there is too little data (for example only a few purchases), say what to do to get better insights instead of guessing.`;

export async function ensureInsightsTable() {
  if (!pool) return;
  await pool.query(`
    alter table budget_state add column if not exists insights_on boolean not null default false;
    create table if not exists ai_insights (
      user_id text primary key references "user"(id) on delete cascade,
      insights jsonb,
      generated_at timestamptz,
      day text,
      runs integer not null default 0
    );
  `);
}

/** A compact summary of the budget, in the person's time zone; no names, email or bank details. */
function summary(raw: unknown, tz: string) {
  return B.inTz(tz, () => {
    const s = B.load(raw);
    const spend = B.spending(s, { days: 45, limit: 120 });
    return {
      currency: s.settings.currency,
      today: B.today(s),
      this_paycheck_by_category: B.byCategory(s, 'this_paycheck'),
      last_paycheck_by_category: B.byCategory(s, 'last_paycheck'),
      last_30_days_by_category: B.byCategory(s, 'last_30_days'),
      recent_purchases: spend.expenses.map(({ date, amount, category, note }) => ({ date, amount, category, note })),
      bills: B.bills(s, 31).all_bills,
      savings: B.savings(s),
      debts: B.debts(s),
      pay_varies: s.settings.incomeKind === 'varies',
    };
  });
}

/**
 * The person's insights: cached ones if fresh, otherwise new ones from Claude.
 * `refresh` asks for new ones (still limited per day).
 */
export async function insightsFor(userId: string, refresh: boolean): Promise<{ insights: Insights | null; error?: string }> {
  const db = pool!;
  const cached = (await db.query('select insights, generated_at, day, runs from ai_insights where user_id = $1', [userId])).rows[0];
  const today = new Date().toISOString().slice(0, 10);
  const runsToday = cached?.day === today ? Number(cached.runs) : 0;
  const fresh = cached?.generated_at && Date.now() - new Date(cached.generated_at).getTime() < FRESH_MS;
  if (cached?.insights && (fresh || runsToday >= MAX_PER_DAY) && !(refresh && runsToday < MAX_PER_DAY)) {
    return { insights: { ...cached.insights, generatedAt: new Date(cached.generated_at).toISOString() } };
  }
  if (runsToday >= MAX_PER_DAY) return { insights: cached?.insights ?? null, error: 'That is all for today. New insights tomorrow.' };

  const row = await getRow(userId);
  if (!row) return { insights: null, error: 'Your budget has not synced yet.' };

  let parsed: z.infer<typeof InsightSchema> | null = null;
  try {
    const response = await claude().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      // Short writing from numbers: low effort is enough.
      output_config: { effort: 'low', format: betaZodOutputFormat(InsightSchema) },
      // If a safety classifier declines, the API retries on a suitable model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: `Here is my budget summary as JSON. Write my insights.\n\n${JSON.stringify(summary(row.state, row.tz))}` }],
    });
    if (response.stop_reason === 'refusal') return { insights: cached?.insights ?? null, error: 'Nia could not write insights this time.' };
    parsed = response.parsed_output ?? null;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { insights: cached?.insights ?? null, error: 'Nia is busy. Try again in a minute.' };
    if (e instanceof Anthropic.APIError) {
      console.error('[insights]', e.status, e.message.slice(0, 200));
      return { insights: cached?.insights ?? null, error: 'Nia could not write insights right now.' };
    }
    throw e;
  }
  if (!parsed) return { insights: cached?.insights ?? null, error: 'Nia could not write insights right now.' };
  const clean = { ...parsed, insights: parsed.insights.slice(0, 4) };
  await db.query(
    `insert into ai_insights (user_id, insights, generated_at, day, runs) values ($1, $2, now(), $3, 1)
     on conflict (user_id) do update set insights = excluded.insights, generated_at = now(),
       runs = case when ai_insights.day = excluded.day then ai_insights.runs + 1 else 1 end, day = excluded.day`,
    [userId, JSON.stringify(clean), today],
  );
  return { insights: { ...clean, generatedAt: new Date().toISOString() } };
}

export async function insightsOn(userId: string) {
  const r = await pool!.query('select insights_on from budget_state where user_id = $1', [userId]);
  return !!r.rows[0]?.insights_on;
}
export async function setInsightsOn(userId: string, on: boolean) {
  const r = await pool!.query('update budget_state set insights_on = $2 where user_id = $1 returning insights_on', [userId, on]);
  if (!on) await clearInsights(userId);
  return r.rowCount ? Boolean(r.rows[0].insights_on) : null;
}

export async function clearInsights(userId: string) {
  if (pool) await pool.query('delete from ai_insights where user_id = $1', [userId]);
}
