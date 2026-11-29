import * as z from 'zod';
import { ADMIN_EMAILS } from './admin';
import { ensureBlogTables, PILLARS, SITE, slugOk, usedSlugs } from './blog';
import { pool } from './db';
import { sendEmail } from './email';

/**
 * Trending posts: once a day, read what's in the news and in Google Trends, let the AI pick the
 * 0-2 topics that matter to people budgeting by the paycheck, and draft a post for each. Drafts
 * wait in /admin/blog: nothing is published until a person reads, checks and approves it.
 */

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'anthropic/claude-opus-5.5';
const OPENROUTER_URL = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1') + '/chat/completions';
export const trendsReady = () => Boolean(process.env.OPENROUTER_API_KEY && pool);

const NEWS_QUERIES = [
  'paycheck OR "cost of living" OR "living paycheck to paycheck"',
  '"grocery prices" OR "gas prices" OR rent OR inflation consumers',
  '"student loan" OR "credit card debt" OR "tax refund" OR "minimum wage" OR SNAP OR "Social Security"',
];

export type Signal = { kind: 'trend' | 'news'; title: string; source?: string; url?: string; date?: string; traffic?: string };

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
const tag = (item: string, name: string) => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '');

async function get(url: string) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; LeftoverBlog/1.0)' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

export async function fetchSignals(): Promise<Signal[]> {
  const out: Signal[] = [];
  const jobs = [
    get('https://trends.google.com/trending/rss?geo=US').then((x) => {
      for (const it of x.split('<item>').slice(1, 26)) out.push({ kind: 'trend', title: tag(it, 'title'), traffic: tag(it, 'ht:approx_traffic') });
    }),
    ...NEWS_QUERIES.map((q) =>
      get(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:2d')}&hl=en-US&gl=US&ceid=US:en`).then((x) => {
        for (const it of x.split('<item>').slice(1, 16))
          out.push({ kind: 'news', title: tag(it, 'title'), source: tag(it, 'source'), url: tag(it, 'link'), date: tag(it, 'pubDate') });
      }),
    ),
  ];
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === 'rejected') console.error('[trends] source failed', String(r.reason).slice(0, 160));
  const seen = new Set<string>();
  return out.filter((s) => s.title && !seen.has(s.title.toLowerCase()) && seen.add(s.title.toLowerCase()));
}

const Draft = z.object({
  topic: z.string(),
  why_now: z.string(),
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  pillar: z.enum(['paycheck', 'saving', 'irregular', 'debt', 'together', 'news']),
  body_markdown: z.string(),
  video_hook: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
});
const Drafts = z.object({ drafts: z.array(Draft) });
export type DraftT = z.infer<typeof Draft>;

const SYSTEM = `You write for Leftover's blog. Leftover is a budgeting app that shows people paid by the paycheck what they can spend each day until their next payday.

Reader: paid weekly, every two weeks or twice a month, often paycheck to paycheck, 20-40, tried budgeting and quit. Plain words, short sentences, warm and direct, never preachy. American English.

Your job: from today's headlines and search trends, pick at most 2 topics that genuinely affect this reader's money in the next few weeks (prices, pay, benefits, taxes, debt, rent, holidays and seasonal costs). Skip sports, celebrities, politics as such, crime, stock tips and anything without a clear "what this means for my paycheck" angle. Returning zero drafts is fine and often right. Avoid topics in the "already covered" list.

For each topic write a complete post in Markdown (no H1; the title is separate), 700-1100 words:
1. Start with the answer in two or three sentences: what changed and what it means for a paycheck.
2. "## What happened": only facts stated in the headlines provided. Name the outlet. Never invent numbers, dates, quotes or details. If a detail isn't in the headline, don't state it; say what to check instead.
3. "## What it means for your paycheck": a worked example with round, clearly hypothetical numbers ("Say you take home $1,600 every two weeks...").
4. "## What to do this week": 3-5 concrete steps.
5. A line containing only {{calculator}} on its own line, where the reader would want to see their own number.
6. "## FAQ" with 3 questions as "### Question?" headings and short answers.
Do not add a Sources section; list the headline links you used in "sources" (only URLs given to you).
No promises of results, no investment advice, no "experts say". Leftover is a planning tool, not financial advice.

Also give: slug (lowercase-words-with-hyphens, under 70 characters), title (under 65 characters, says the topic and the paycheck angle), description (under 155 characters), pillar, why_now (one sentence for the editor), and video_hook: a first line for a 30-second TikTok in the "What's left?" style.`;

export async function draftFromSignals(signals: Signal[], covered: string[]): Promise<{ drafts: DraftT[] } | { error: string }> {
  const lines = signals.map((s) => (s.kind === 'trend' ? `TREND: ${s.title}${s.traffic ? ` (${s.traffic} searches)` : ''}` : `NEWS: ${s.title} | ${s.source ?? ''} | ${s.date ?? ''} | ${s.url ?? ''}`));
  const prompt = `Today is ${new Date().toISOString().slice(0, 10)}.\n\nAlready covered (do not repeat): ${covered.slice(0, 80).join(', ') || 'nothing yet'}\n\nHeadlines and trends:\n${lines.join('\n')}`;
  const schema = z.toJSONSchema(Drafts, { target: 'draft-7' });
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'content-type': 'application/json', 'x-title': 'Leftover', 'http-referer': SITE() },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        max_tokens: 16000,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'drafts', strict: true, schema } },
      }),
      signal: AbortSignal.timeout(300_000),
    });
  } catch (e) {
    return { error: `AI request failed: ${e instanceof Error ? e.message : e}` };
  }
  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
  if (!res.ok || !body?.choices?.length) return { error: `AI error ${res.status}: ${body?.error?.message?.slice(0, 200) ?? ''}` };
  try {
    const parsed = Drafts.safeParse(JSON.parse(body.choices[0].message?.content ?? ''));
    return parsed.success ? { drafts: parsed.data.drafts.slice(0, 2) } : { error: 'AI answer did not match the format' };
  } catch {
    return { error: 'AI answer was not JSON' };
  }
}

const allowedUrls = (signals: Signal[]) => new Set(signals.map((s) => s.url).filter(Boolean) as string[]);

/** Clean up a draft before saving: a safe unique slug, only source links we actually gave it. */
export function tidy(d: DraftT, signals: Signal[], taken: Set<string>) {
  let slug = d.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '');
  if (!slugOk(slug)) slug = 'news-' + new Date().toISOString().slice(0, 10);
  const base = slug;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  taken.add(slug);
  const ok = allowedUrls(signals);
  return {
    ...d,
    slug,
    pillar: d.pillar in PILLARS ? d.pillar : 'news',
    title: d.title.slice(0, 120),
    description: d.description.slice(0, 200),
    // Strip any raw HTML and any H1 the model added.
    body_markdown: d.body_markdown.replace(/<[^>]+>/g, '').replace(/^# .*\n/m, ''),
    sources: d.sources.filter((s) => ok.has(s.url)).slice(0, 6),
  };
}

let running = false;
/** One run: fetch, draft, save, email the admins. `force` runs even if today already ran. */
export async function runTrends(force = false): Promise<{ drafts: number; note: string }> {
  if (!pool) return { drafts: 0, note: 'no database' };
  if (!trendsReady()) return { drafts: 0, note: 'OPENROUTER_API_KEY is not set' };
  if (running) return { drafts: 0, note: 'already running' };
  running = true;
  const today = new Date().toISOString().slice(0, 10);
  try {
    await ensureBlogTables();
    if (!force) {
      const claimed = await pool.query(`insert into blog_run (day, note) values ($1, 'running') on conflict do nothing returning day`, [today]);
      if (!claimed.rowCount) return { drafts: 0, note: 'already ran today' };
    }
    const signals = await fetchSignals();
    if (!signals.length) {
      await note(today, 0, 'no headlines could be fetched');
      return { drafts: 0, note: 'no headlines could be fetched' };
    }
    const covered = (await pool.query(`select title from blog_post where created_at > now() - interval '45 days'`)).rows.map((r) => r.title as string);
    const r = await draftFromSignals(signals, covered);
    if ('error' in r) {
      await note(today, 0, r.error);
      return { drafts: 0, note: r.error };
    }
    const taken = await usedSlugs();
    const saved: { slug: string; title: string; why: string }[] = [];
    for (const raw of r.drafts) {
      const d = tidy(raw, signals, taken);
      await pool.query(
        `insert into blog_post (slug, title, description, body, pillar, status, topic, why_now, video_hook, sources)
         values ($1, $2, $3, $4, $5, 'draft', $6, $7, $8, $9)`,
        [d.slug, d.title, d.description, d.body_markdown, d.pillar, d.topic, d.why_now, d.video_hook, JSON.stringify(d.sources)],
      );
      saved.push({ slug: d.slug, title: d.title, why: d.why_now });
    }
    const msg = saved.length ? `${saved.length} draft${saved.length > 1 ? 's' : ''}` : 'nothing relevant today';
    await note(today, saved.length, msg);
    if (saved.length) await emailAdmins(saved).catch((e) => console.error('[trends] email', e instanceof Error ? e.message : e));
    console.log(`[trends] ${today}: ${msg}`);
    return { drafts: saved.length, note: msg };
  } finally {
    running = false;
  }
}

async function note(day: string, drafts: number, text: string) {
  await pool!.query(`insert into blog_run (day, drafts, note) values ($1, $2, $3) on conflict (day) do update set drafts = blog_run.drafts + excluded.drafts, note = excluded.note, at = now()`, [day, drafts, text]);
}

async function emailAdmins(saved: { slug: string; title: string; why: string }[]) {
  if (!ADMIN_EMAILS.length) return;
  const link = `${SITE()}/admin/blog`;
  const list = saved.map((s) => `<li><b>${s.title.replace(/</g, '&lt;')}</b><br><span style="color:#6B6B5E">${s.why.replace(/</g, '&lt;')}</span></li>`).join('');
  for (const to of ADMIN_EMAILS)
    await sendEmail(
      to,
      `${saved.length} trending draft${saved.length > 1 ? 's' : ''} to review`,
      `<p style="font-size:18px;font-weight:800">New drafts for the Leftover blog</p><ul style="font-size:16px;line-height:1.5">${list}</ul><p><a href="${link}">Review them in the admin</a>. Nothing is published until you approve it.</p>`,
      `New drafts for the Leftover blog:\n${saved.map((s) => `- ${s.title}: ${s.why}`).join('\n')}\n\nReview: ${link}`,
    );
}

/** Check every 15 minutes; run once a day after TRENDS_HOUR_UTC (default 13:00 UTC, 8am Eastern). */
export function scheduleTrends() {
  if (!trendsReady() || process.env.TRENDS_OFF === '1') return;
  const hour = Number(process.env.TRENDS_HOUR_UTC ?? 13);
  const tick = () => {
    if (new Date().getUTCHours() >= hour) runTrends().catch((e) => console.error('[trends]', e instanceof Error ? e.message : e));
  };
  setInterval(tick, 15 * 60 * 1000);
  setTimeout(tick, 60 * 1000);
}
