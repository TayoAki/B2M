import { randomBytes } from 'node:crypto';
import { SITE } from './blog';
import { pool } from './db';
import { sendEmail } from './email';

/**
 * The email list: the free 7-day "Get to Payday" course, then a weekly note. Day 1 goes out at
 * signup; a daily check sends the next day to anyone due. Every email has a one-click unsubscribe.
 * US law (CAN-SPAM) needs a postal address in each email: set MAIL_POSTAL_ADDRESS.
 */

export async function ensureSubscriberTable() {
  if (!pool) return;
  await pool.query(`
    create table if not exists subscriber (
      email text primary key,
      source text,
      page text,
      token text not null unique,
      course_day integer not null default 0,
      last_sent_at timestamptz,
      created_at timestamptz not null default now(),
      unsubscribed_at timestamptz
    );
  `);
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

type Day = { subject: string; body: string; cta?: { text: string; href: string } };

/** The course. Short, one idea and one action each, written for someone paid by the paycheck. */
export const COURSE: Day[] = [
  {
    subject: 'Your daily number (day 1 of 7)',
    body: `<p>Hi, it's Tayo from Leftover. For the next seven days you'll get one short email a day, each with one thing to do with your next paycheck.</p>
<p><b>Today: find your daily number.</b> Take your next paycheck. Subtract the bills that come out before the paycheck after it, and whatever you want to save. Divide what's left by the days until you're paid again.</p>
<p>That's what you can spend each day: on food, gas, fun, everything. If you spend less today, the rest rolls into tomorrow.</p>
<p>The calculator does the math in a minute:</p>`,
    cta: { text: 'Find my daily number', href: '/tools/daily-spending-calculator' },
  },
  {
    subject: 'Which bills come out of which paycheck (day 2)',
    body: `<p><b>Today: give every bill a paycheck.</b> Write down each bill and its due date. Then, for each one, pick the paycheck that lands before it.</p>
<p>Most "I'm broke before payday" weeks happen because two big bills hit the same paycheck. Seeing it on paper is half the fix. Sometimes a single call to move a due date fixes the rest.</p>`,
    cta: { text: 'Read: which bills from which paycheck', href: '/blog/which-bills-from-which-paycheck' },
  },
  {
    subject: 'Pay yourself first, even $20 (day 3)',
    body: `<p><b>Today: set up one automatic transfer on payday.</b> Pick an amount small enough that you won't miss it: $20 is fine. Send it to savings the day you're paid, before you spend anything.</p>
<p>The amount matters less than the habit. You can raise it later; the hard part is starting.</p>`,
    cta: { text: 'See when you hit your goal', href: '/tools/savings-goal-calculator' },
  },
  {
    subject: 'The bills nobody budgets for (day 4)',
    body: `<p><b>Today: list your once-a-year costs.</b> Car insurance, registrations, renewals, birthdays, the holidays. Add them up and divide by the paychecks in a year.</p>
<p>That's what to set aside each paycheck so none of them is a surprise again. People call this a sinking fund. It's the difference between a budget that holds and one that breaks every few months.</p>`,
    cta: { text: 'Read: saving for once-a-year bills', href: '/blog/saving-for-once-a-year-bills' },
  },
  {
    subject: 'Cancel one thing (day 5)',
    body: `<p><b>Today: find one subscription to cancel.</b> Search your email for "receipt", "renewal" and "trial", and scan your last statement for small repeating charges.</p>
<p>Whatever you cancel, move the same amount to the goal you started on day 3. Same money, better job.</p>`,
    cta: { text: 'Read: find forgotten subscriptions', href: '/blog/cancel-forgotten-subscriptions' },
  },
  {
    subject: 'When pay changes (day 6)',
    body: `<p><b>Today: if your pay changes, budget on a lean month.</b> Look at your last few months of take-home pay and plan everyday spending on the lowest one.</p>
<p>A better month then becomes extra: build a buffer first, then goals. If your pay is the same every time, use today to add $5 more to your payday transfer.</p>`,
    cta: { text: 'Find my baseline', href: '/tools/lean-month-calculator' },
  },
  {
    subject: 'Make it automatic (day 7)',
    body: `<p><b>Today: let something keep the number for you.</b> You now know your daily number, which paycheck pays which bill, what to save and what to set aside for the big once-a-year costs.</p>
<p>Leftover keeps all of that up to date as you spend, counts down to payday and carries what you don't spend into tomorrow. It's free and works in your browser.</p>
<p>From here you'll get one short email a week. Reply any time: I read every one.</p>`,
    cta: { text: 'Open Leftover', href: '/?utm_source=email&utm_medium=course&utm_campaign=day7' },
  },
];

function render(d: Day, token: string, day: number) {
  const unsub = `${SITE()}/unsubscribe?t=${token}`;
  const href = d.cta ? (d.cta.href.startsWith('/') ? SITE() + d.cta.href : d.cta.href) + (d.cta.href.includes('utm_') ? '' : `${d.cta.href.includes('?') ? '&' : '?'}utm_source=email&utm_medium=course&utm_campaign=day${day}`) : '';
  const address = process.env.MAIL_POSTAL_ADDRESS || '';
  const html = `<div style="font-size:16px;line-height:1.6">${d.body}${d.cta ? `<p style="margin:24px 0"><a href="${href}" style="display:inline-block;background:#15150F;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${d.cta.text}</a></p>` : ''}
<p style="font-size:13px;color:#6B6B5E;margin-top:32px">You signed up for the Get to Payday course at ${SITE().replace(/^https?:\/\//, '')}. <a href="${unsub}" style="color:#6B6B5E">Unsubscribe</a>.${address ? `<br>${address.replace(/</g, '&lt;')}` : ''}<br>Leftover is a planning tool, not financial advice.</p></div>`;
  const text = `${d.body.replace(/<[^>]+>/g, '').replace(/\n+/g, '\n\n')}${d.cta ? `\n\n${d.cta.text}: ${href}` : ''}\n\nUnsubscribe: ${unsub}${address ? `\n${address}` : ''}`;
  return { html, text, unsub: `${SITE()}/api/unsubscribe?t=${token}` };
}

export async function subscribe(emailRaw: string, source: string, page: string): Promise<{ ok: true } | { error: string }> {
  if (!pool) return { error: 'Signups are not set up on this server.' };
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'That email does not look right.' };
  const token = randomBytes(18).toString('base64url');
  const r = await pool.query(
    `insert into subscriber (email, source, page, token) values ($1, $2, $3, $4)
     on conflict (email) do update set unsubscribed_at = null, source = coalesce(subscriber.source, excluded.source)
     returning token, course_day, (xmax = 0) as fresh, last_sent_at`,
    [email, source.slice(0, 60), page.slice(0, 200), token],
  );
  const row = r.rows[0];
  // Already on the list and already sent day 1: don't send it again (and don't reveal anything).
  if (row.course_day > 0) return { ok: true };
  await sendDay(email, row.token, 1);
  return { ok: true };
}

async function sendDay(email: string, token: string, day: number) {
  const d = COURSE[day - 1];
  if (!d) return;
  const { html, text, unsub } = render(d, token, day);
  await sendEmail(email, d.subject, html, text, { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  await pool!.query('update subscriber set course_day = $2, last_sent_at = now() where email = $1', [email, day]);
}

/** Send the next course day to everyone whose last email was at least 20 hours ago. */
export async function sendDueCourse() {
  if (!pool) return 0;
  const due = await pool.query(
    `select email, token, course_day from subscriber
     where unsubscribed_at is null and course_day between 1 and $1 and last_sent_at < now() - interval '20 hours' limit 500`,
    [COURSE.length - 1],
  );
  let n = 0;
  for (const s of due.rows) {
    try {
      await sendDay(s.email, s.token, s.course_day + 1);
      n++;
    } catch (e) {
      console.error('[course] send failed', e instanceof Error ? e.message : e);
    }
  }
  return n;
}

export function scheduleCourse() {
  if (!pool) return;
  const tick = () => sendDueCourse().then((n) => n && console.log(`[course] sent ${n}`)).catch((e) => console.error('[course]', e instanceof Error ? e.message : e));
  setInterval(tick, 30 * 60 * 1000);
  setTimeout(tick, 90 * 1000);
}

export async function unsubscribe(token: string) {
  if (!pool || !/^[A-Za-z0-9_-]{10,40}$/.test(token)) return false;
  const r = await pool.query('update subscriber set unsubscribed_at = coalesce(unsubscribed_at, now()) where token = $1', [token]);
  return (r.rowCount ?? 0) > 0;
}

export async function counts() {
  if (!pool) return { total: 0, new7: 0, unsub: 0 };
  const r = await pool.query(`select count(*) filter (where unsubscribed_at is null)::int as total,
    count(*) filter (where created_at > now() - interval '7 days' and unsubscribed_at is null)::int as new7,
    count(*) filter (where unsubscribed_at is not null)::int as unsub from subscriber`);
  return r.rows[0] as { total: number; new7: number; unsub: number };
}
