import { pool } from './db';

/**
 * The admin dashboard: who has an account, when they signed up and when they last used Leftover.
 * Only for the emails in ADMIN_EMAILS, and only after the authenticator code (see index.ts).
 * It shows no amounts, transactions or bank details.
 */
export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
export const isAdmin = (email: string) => ADMIN_EMAILS.includes(email.trim().toLowerCase());

/** How long one authenticator code keeps the dashboard open. */
export const ADMIN_MFA_MS = 12 * 60 * 60 * 1000;

function db() {
  if (!pool) throw new Error('no database');
  return pool;
}

export async function ensureSeenTable() {
  if (!pool) return;
  await pool.query(`
    create table if not exists user_seen (
      user_id text primary key references "user"(id) on delete cascade,
      seen_at timestamptz not null default now(),
      platform text
    );
  `);
}

/** Note that someone used the app. At most once every 5 minutes per person, and never blocks the request. */
const lastTouch = new Map<string, number>();
export function touch(userId: string, userAgent: string) {
  if (!pool) return;
  const now = Date.now();
  if ((lastTouch.get(userId) ?? 0) > now - 5 * 60 * 1000) return;
  lastTouch.set(userId, now);
  if (lastTouch.size > 50_000) lastTouch.clear();
  pool
    .query(
      `insert into user_seen (user_id, seen_at, platform) values ($1, now(), $2)
       on conflict (user_id) do update set seen_at = now(), platform = excluded.platform`,
      [userId, platformOf(userAgent)],
    )
    .catch(() => {});
}

export function platformOf(ua: string) {
  if (!ua) return null;
  if (/Expo|okhttp|CFNetwork|Darwin/i.test(ua) && !/Mozilla/i.test(ua)) return 'iPhone app';
  if (/iPhone|iPad/i.test(ua)) return 'Web (iPhone)';
  if (/Android/i.test(ua)) return 'Web (Android)';
  if (/Mozilla/i.test(ua)) return 'Web (desktop)';
  return 'Other';
}

export async function adminOk(sessionId: string) {
  const r = await db().query('select verified_at from mfa_session where session_id = $1', [sessionId]);
  const v = r.rows[0]?.verified_at;
  return !!v && Date.now() - new Date(v).getTime() < ADMIN_MFA_MS;
}

export type AdminUser = {
  email: string;
  created: Date;
  lastSignIn: Date | null;
  lastSeen: Date | null;
  platform: string | null;
  budget: boolean;
  bank: number;
  insights: boolean;
  mfa: boolean;
};

export async function overview() {
  const q = db();
  const [totals, days, users] = await Promise.all([
    q.query(`
      with seen as (
        select u.id,
          greatest(s.seen_at, b.updated_at, (select max("updatedAt") from session where "userId" = u.id)) as last
        from "user" u left join user_seen s on s.user_id = u.id left join budget_state b on b.user_id = u.id
      )
      select
        (select count(*) from "user")::int as users,
        (select count(*) from "user" where "createdAt" > now() - interval '1 day')::int as new1,
        (select count(*) from "user" where "createdAt" > now() - interval '7 days')::int as new7,
        (select count(*) from "user" where "createdAt" > now() - interval '30 days')::int as new30,
        (select count(*) from seen where last > now() - interval '1 day')::int as active1,
        (select count(*) from seen where last > now() - interval '7 days')::int as active7,
        (select count(*) from seen where last > now() - interval '30 days')::int as active30,
        (select count(distinct user_id) from budget_state)::int as synced,
        (select count(distinct user_id) from plaid_item)::int as bank,
        (select count(*) from budget_state where insights_on)::int as insights,
        (select count(*) from user_mfa where device_secret is not null or totp_secret is not null)::int as mfa,
        (select count(*) from subscriber where unsubscribed_at is null)::int as subs,
        (select count(*) from subscriber where unsubscribed_at is null and created_at > now() - interval '7 days')::int as subs7
    `),
    q.query(`
      select to_char(d, 'YYYY-MM-DD') as day,
        (select count(*) from "user" where "createdAt"::date = d)::int as signups,
        (select count(*) from user_seen where seen_at::date = d)::int as seen
      from generate_series((now() - interval '29 days')::date, now()::date, interval '1 day') as d
      order by d
    `),
    q.query(`
      select u.email, u."createdAt" as created,
        (select max("createdAt") from session where "userId" = u.id) as last_sign_in,
        greatest(s.seen_at, b.updated_at, (select max("updatedAt") from session where "userId" = u.id)) as last_seen,
        coalesce(s.platform, (select "userAgent" from session where "userId" = u.id order by "updatedAt" desc limit 1)) as platform,
        b.user_id is not null as budget,
        (select count(*) from plaid_item where user_id = u.id)::int as bank,
        coalesce(b.insights_on, false) as insights,
        exists (select 1 from user_mfa m where m.user_id = u.id and (m.device_secret is not null or m.totp_secret is not null)) as mfa
      from "user" u left join user_seen s on s.user_id = u.id left join budget_state b on b.user_id = u.id
      order by last_seen desc nulls last
      limit 500
    `),
  ]);
  return {
    totals: totals.rows[0] as Record<string, number>,
    days: days.rows as { day: string; signups: number; seen: number }[],
    users: users.rows.map(
      (r): AdminUser => ({
        email: r.email,
        created: r.created,
        lastSignIn: r.last_sign_in,
        lastSeen: r.last_seen,
        // Older rows only have a session's browser string; turn it into the same labels.
        platform: r.platform && /\s|\//.test(r.platform) ? platformOf(r.platform) : r.platform,
        budget: r.budget,
        bank: r.bank,
        insights: r.insights,
        mfa: r.mfa,
      }),
    ),
  };
}
