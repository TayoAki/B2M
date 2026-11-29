import * as z from 'zod';
import { esc, shell, SITE, slugOk, usedSlugs } from './blog';
import { pool } from './db';

/**
 * Reader paycheck teardowns: readers share their paycheck, bills and what's hard (with permission),
 * and the admin turns one into a teardown post. The AI drafts it with names and identifying details
 * changed; a person reviews it in /admin/blog before it's published. This is the "do the legwork,
 * then post what you found" loop, with real reader stories instead of made-up ones.
 */

export async function ensureStoryTable() {
  if (!pool) return;
  await pool.query(`
    create table if not exists paycheck_story (
      id serial primary key,
      email text not null,
      first_name text,
      pay text not null,
      freq text not null,
      bills text not null,
      hard text,
      consent boolean not null,
      status text not null default 'new',
      draft_slug text,
      created_at timestamptz not null default now()
    );
  `);
}

export type Story = { id: number; email: string; first_name: string | null; pay: string; freq: string; bills: string; hard: string | null; consent: boolean; status: string; draft_slug: string | null; created_at: Date };

const FREQS = ['weekly', 'every two weeks', 'twice a month', 'monthly', 'it changes'];

export async function saveStory(b: Record<string, unknown>): Promise<{ ok: true } | { error: string }> {
  if (!pool) return { error: 'Not set up on this server.' };
  const str = (k: string, max: number) => (typeof b[k] === 'string' ? (b[k] as string).trim().slice(0, max) : '');
  const email = str('email', 254).toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i.test(email)) return { error: 'Add an email so we can ask before we publish anything.' };
  const pay = str('pay', 40);
  const freq = str('freq', 30);
  const bills = str('bills', 4000);
  if (!pay || !bills) return { error: 'Add your take-home pay and your bills.' };
  if (!FREQS.includes(freq)) return { error: 'Pick how often you are paid.' };
  if (b.consent !== true) return { error: 'Tick the box to say we can use your numbers in an anonymous teardown.' };
  await pool.query(`insert into paycheck_story (email, first_name, pay, freq, bills, hard, consent) values ($1, $2, $3, $4, $5, $6, true)`, [email, str('first_name', 40) || null, pay, freq, bills, str('hard', 3000) || null]);
  return { ok: true };
}

export async function listStories(): Promise<Story[]> {
  if (!pool) return [];
  return (await pool.query('select * from paycheck_story order by created_at desc limit 200')).rows;
}

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'anthropic/claude-opus-5.5';
const OPENROUTER_URL = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1') + '/chat/completions';

const Teardown = z.object({ slug: z.string(), title: z.string(), description: z.string(), body_markdown: z.string(), video_hook: z.string(), why_now: z.string() });

const SYSTEM = `You write "paycheck teardown" posts for Leftover's blog. Leftover is a budgeting app that shows people paid by the paycheck what they can spend each day until payday.

You get one reader's real submission: take-home pay, how often they're paid, their bills in their own words, and what's hard. They agreed to an anonymous teardown.

Privacy: never use their real name or email. Give them a different, gender-neutral first name and say in the first paragraph: "A reader shared their paycheck with us (we changed their name and a few details)." Round amounts to the nearest $5 or $10 and drop employer names, places, people's names and anything identifying.

Write the post in Markdown (no H1), 900-1300 words, warm and never judgmental, plain words, American English:
1. One short opening paragraph with the answer: the one change that helps most, and the daily number before and after.
2. "## The paycheck": pay and schedule.
3. "## Where it goes now": a Markdown table of bills per paycheck (convert monthly bills to per-paycheck: monthly × 12 ÷ paychecks a year; weekly 52, every two weeks 26, twice a month 24, monthly 12). Show the daily number now: (pay − bills per paycheck − saving) ÷ days between paychecks (365 ÷ paychecks a year). Check every number.
4. "## What's leaking": 2-4 specific things from their own list (bill timing, subscriptions, no sinking fund for yearly costs, etc.). Only use what they actually wrote; if something is unclear, say what you assumed.
5. "## The fix": 3 concrete changes with the dollars each frees up.
6. "## Before and after": a table with the daily number before and after, with the math.
7. A line containing only {{calculator}}.
8. "## What you can copy": 3 bullets anyone can do this week.
9. "## FAQ": 3 questions as "### Question?" headings with short answers.
Link to /blog/how-to-budget-by-paycheck and one or two of: /blog/which-bills-from-which-paycheck, /blog/cancel-forgotten-subscriptions, /blog/saving-for-once-a-year-bills, /blog/how-much-should-i-spend-a-day, /blog/budget-when-your-pay-changes.
No invented statistics, no promises, no investment advice. Leftover is a planning tool, not financial advice.

Also: slug ("paycheck-teardown-" + a few words, lowercase with hyphens, under 70 characters), title (starts "Paycheck teardown:", under 62 characters), description (under 155 characters), video_hook (the first line of a 30-second TikTok in the "What's left?" style), why_now (one sentence for the editor).`;

export async function draftTeardown(id: number): Promise<{ slug: string } | { error: string }> {
  if (!pool) return { error: 'no database' };
  if (!process.env.OPENROUTER_API_KEY) return { error: 'OPENROUTER_API_KEY is not set' };
  const s: Story | undefined = (await pool.query('select * from paycheck_story where id = $1', [id])).rows[0];
  if (!s) return { error: 'not found' };
  if (!s.consent) return { error: 'no consent' };
  const prompt = `Reader submission (anonymize it):\nTake-home pay per paycheck: ${s.pay}\nPaid: ${s.freq}\nBills, in their words:\n${s.bills}\nWhat's hard, in their words:\n${s.hard || '(nothing written)'}`;
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'content-type': 'application/json', 'x-title': 'Leftover', 'http-referer': SITE() },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        max_tokens: 12000,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'teardown', strict: true, schema: z.toJSONSchema(Teardown, { target: 'draft-7' }) } },
      }),
      signal: AbortSignal.timeout(240_000),
    });
  } catch (e) {
    return { error: `AI request failed: ${e instanceof Error ? e.message : e}` };
  }
  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  let d: z.infer<typeof Teardown>;
  try {
    const parsed = Teardown.safeParse(JSON.parse(body?.choices?.[0]?.message?.content ?? ''));
    if (!parsed.success) return { error: 'AI answer did not match the format' };
    d = parsed.data;
  } catch {
    return { error: `AI error ${res.status}` };
  }
  // The email and name never reach the post, even if the model slipped.
  let text = d.body_markdown.replace(/<[^>]+>/g, '').replace(/^# .*\n/m, '').split(s.email).join('[email removed]');
  if (s.first_name && s.first_name.length > 1) text = text.replace(new RegExp(`\\b${s.first_name.replace(/[^A-Za-z'-]/g, '')}\\b`, 'gi'), 'the reader');
  let slug = d.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '');
  if (!slugOk(slug)) slug = `paycheck-teardown-${id}`;
  const taken = await usedSlugs();
  for (let i = 2, base = slug; taken.has(slug); i++) slug = `${base}-${i}`;
  await pool.query(
    `insert into blog_post (slug, title, description, body, pillar, status, topic, why_now, video_hook, sources) values ($1, $2, $3, $4, 'paycheck', 'draft', 'teardown', $5, $6, '[]')`,
    [slug, d.title.slice(0, 120), d.description.slice(0, 200), text, `Reader story #${id}. ${d.why_now}`, d.video_hook],
  );
  await pool.query(`update paycheck_story set status = 'drafted', draft_slug = $2 where id = $1`, [id, slug]);
  return { slug };
}

// ---- Pages ----

export function sharePage() {
  const body = `<div style="max-width:680px;margin:0 auto"><div class="crumbs"><a href="/blog">Guides</a></div>
<span class="tag">Paycheck teardowns</span><h1>Get your paycheck torn down, free</h1>
<p class="lead">Tell us what comes in and what goes out. We'll work through it like a case study (where it goes, what's leaking, three fixes, and your daily number before and after) and, with your OK, publish it anonymously so others can learn from it.</p>
<form id="f" class="cta" style="display:grid;gap:14px">
<style>#f label{display:grid;gap:6px;font-weight:700;font-size:15px}#f input,#f select,#f textarea{font:inherit;font-weight:400;font-size:17px;padding:12px 14px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);width:100%}#f .check{display:flex;gap:10px;align-items:flex-start;font-weight:400}#f .check input{width:auto;margin-top:6px}</style>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px"><label>Take-home pay per paycheck<input name="pay" required placeholder="$1,600" maxlength="40"></label>
<label>How often you're paid<select name="freq"><option>every two weeks</option><option>weekly</option><option>twice a month</option><option>monthly</option><option>it changes</option></select></label></div>
<label>Your bills and what they cost (one per line, roughly is fine)<textarea name="bills" rows="7" required maxlength="4000" placeholder="Rent $1,250 on the 1st&#10;Phone $65&#10;Car insurance $140&#10;Spotify, Netflix, gym&#10;Credit card minimum $45"></textarea></label>
<label>What's hard right now? (optional)<textarea name="hard" rows="3" maxlength="3000" placeholder="I'm always out of money the week before payday…"></textarea></label>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px"><label>First name (never published)<input name="first_name" maxlength="40" autocomplete="given-name"></label>
<label>Email (so we can send it to you first)<input name="email" type="email" required autocomplete="email"></label></div>
<label class="check"><input type="checkbox" name="consent" required> <span>You can use my numbers in an anonymous teardown on the Leftover blog. You'll change my name and any details that could identify me, and send it to me before it goes up.</span></label>
<label class="check"><input type="checkbox" name="course"> <span>Also send me the free 7-day "Get to Payday" email course.</span></label>
<button class="btn" type="submit">Send my paycheck</button><p class="ok" role="status" style="margin:0"></p></form>
<h2>How it works</h2><ol><li>We read every one. Not every paycheck becomes a post, but we reply to as many as we can.</li><li>If we pick yours, we write the teardown, change the details, and email it to you first.</li><li>Want it taken down later? Reply to any email and it's gone.</li></ol>
<p class="sub" style="font-size:15px">Leftover is a planning tool, not financial advice. See <a href="/blog/editorial-policy">how we write and review</a>.</p></div>`;
  const script = `document.getElementById('f').onsubmit=async(e)=>{e.preventDefault();const f=e.target,o=f.querySelector('.ok'),b=f.querySelector('button');b.disabled=true;o.textContent='';
const d={pay:f.pay.value,freq:f.freq.value,bills:f.bills.value,hard:f.hard.value,first_name:f.first_name.value,email:f.email.value,consent:f.consent.checked,course:f.course.checked};
try{const r=await fetch('/api/story',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)});const j=await r.json();if(!r.ok)throw new Error(j.error||'Could not send. Try again.');
f.reset();o.textContent='Got it, thank you. We read every one, and we will email you before anything is published.';try{window.umami&&umami.track('story_submitted')}catch(x){}}catch(x){o.textContent=x.message}b.disabled=false}`;
  return shell({ title: 'Free paycheck teardown: share your budget | Leftover', description: 'Share your take-home pay and bills and get a free, anonymous paycheck teardown: what is leaking, three fixes, and your daily number.', path: '/share-your-paycheck', body, script });
}

export function storiesAdmin(stories: Story[], shellAdmin: (title: string, body: string, script: string) => string) {
  const rows = stories
    .map(
      (s) => `<tr><td>#${s.id}<br><span class="small">${new Date(s.created_at).toISOString().slice(0, 10)}</span></td><td><b>${esc(s.pay)}</b>, ${esc(s.freq)}<br><span class="small" style="white-space:pre-wrap">${esc(s.bills.slice(0, 400))}</span>${s.hard ? `<br><i class="small">${esc(s.hard.slice(0, 300))}</i>` : ''}</td>
<td>${esc(s.email)}</td><td>${s.draft_slug ? `<a href="/admin/blog/${esc(s.draft_slug)}">Draft ready</a>` : `<button data-id="${s.id}" style="width:auto;padding:0 14px;min-height:38px;margin:0;font-size:14px">Draft teardown</button>`}</td></tr>`,
    )
    .join('');
  const body = `<style>table{border-collapse:collapse;width:100%;font-size:15px}td,th{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:16px}</style>
<p class="small"><a href="/admin/blog" style="color:var(--sub)">← Blog drafts</a></p><h1>Reader paychecks</h1><p class="small">Readers who shared their paycheck at /share-your-paycheck and agreed to an anonymous teardown. "Draft teardown" writes a draft into Blog drafts (1-2 minutes). Email the reader the draft before you publish it.</p>
<div class="scroll"><table><thead><tr><th>#</th><th>Paycheck</th><th>Email</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4">None yet. Share the link at the end of your videos and emails.</td></tr>'}</tbody></table></div><p class="err" id="err"></p>`;
  const script = `document.querySelectorAll('button[data-id]').forEach(b=>b.onclick=async()=>{b.disabled=true;b.textContent='Drafting…';try{const r=await fetch('/api/admin/story/'+b.dataset.id,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});const j=await r.json();if(!r.ok)throw new Error(j.error||'failed');location.href='/admin/blog/'+j.slug}catch(x){document.getElementById('err').textContent=x.message;b.disabled=false;b.textContent='Draft teardown'}})`;
  return shellAdmin('Reader paychecks', body, script);
}
