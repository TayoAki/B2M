import pg from 'pg';

/**
 * Postgres: Better Auth's own tables (user, session, oauth clients...) plus two of ours.
 * budget_state holds each person's budget, synced from their phone, so their AI can read it.
 * ai_pending holds spending an AI logged, until the phone picks it up.
 */
export const DATABASE_URL = process.env.DATABASE_URL || '';
export const pool = DATABASE_URL
  ? new pg.Pool({
      connectionString: DATABASE_URL,
      max: 10,
      // Railway's private network needs no TLS; a public URL does.
      ssl: /sslmode=require|proxy\.rlwy\.net/.test(DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
    })
  : null;

export async function ensureTables() {
  if (!pool) return;
  await pool.query(`
    create table if not exists budget_state (
      user_id text primary key references "user"(id) on delete cascade,
      state jsonb not null,
      tz text not null default 'UTC',
      rev integer not null default 1,
      ai_write boolean not null default false,
      updated_at timestamptz not null default now()
    );
    create table if not exists ai_pending (
      id text primary key,
      user_id text not null references "user"(id) on delete cascade,
      kind text not null,
      payload jsonb not null,
      source text,
      created_at timestamptz not null default now()
    );
    create index if not exists ai_pending_user on ai_pending(user_id);
  `);
}

export type Row = { state: unknown; tz: string; rev: number; ai_write: boolean; updated_at: Date };
export type Pending = { id: string; kind: string; payload: Record<string, unknown>; source: string | null; created_at: Date };

function db() {
  if (!pool) throw new Error('no database');
  return pool;
}

export async function getRow(userId: string): Promise<Row | null> {
  const r = await db().query('select state, tz, rev, ai_write, updated_at from budget_state where user_id = $1', [userId]);
  return r.rows[0] ?? null;
}

export async function getPending(userId: string): Promise<Pending[]> {
  const r = await db().query('select id, kind, payload, source, created_at from ai_pending where user_id = $1 order by created_at', [userId]);
  return r.rows;
}

/**
 * Save the phone's budget. Spending an AI logged that the phone has not confirmed yet is kept,
 * so a phone that had not heard about it cannot wipe it out.
 */
export async function putState(userId: string, state: { expenses?: { id: string }[] }, tz: string) {
  const pending = await getPending(userId);
  const ids = new Set((state.expenses ?? []).map((e) => e.id));
  const missing = pending.filter((p) => p.kind === 'expense' && !ids.has(String(p.payload.id))).map((p) => p.payload);
  const merged = missing.length ? { ...state, expenses: [...missing, ...(state.expenses ?? [])] } : state;
  const r = await db().query(
    `insert into budget_state (user_id, state, tz) values ($1, $2, $3)
     on conflict (user_id) do update set state = excluded.state, tz = excluded.tz, rev = budget_state.rev + 1, updated_at = now()
     returning rev, updated_at`,
    [userId, JSON.stringify(merged), tz],
  );
  return r.rows[0] as { rev: number; updated_at: Date };
}

export async function setAiWrite(userId: string, on: boolean) {
  const r = await db().query('update budget_state set ai_write = $2 where user_id = $1 returning ai_write', [userId, on]);
  return r.rowCount ? Boolean(r.rows[0].ai_write) : null;
}

/** An AI logged spending: add it to the saved budget now and queue it for the phone. */
export async function addPendingExpense(userId: string, expense: { id: string; amountCents: number; category: string; note: string; ts: number }, source: string) {
  const c = await db().connect();
  try {
    await c.query('begin');
    const r = await c.query('select state from budget_state where user_id = $1 for update', [userId]);
    if (!r.rows[0]) throw new Error('no budget');
    const state = r.rows[0].state as { expenses?: unknown[] };
    const next = { ...state, expenses: [expense, ...(state.expenses ?? [])] };
    await c.query('update budget_state set state = $2, rev = rev + 1, updated_at = now() where user_id = $1', [userId, JSON.stringify(next)]);
    await c.query('insert into ai_pending (id, user_id, kind, payload, source) values ($1, $2, $3, $4, $5)', [expense.id, userId, 'expense', JSON.stringify(expense), source]);
    // Keep the queue small: a phone that never comes back should not grow it forever.
    await c.query(`delete from ai_pending where user_id = $1 and id not in (select id from ai_pending where user_id = $1 order by created_at desc limit 200)`, [userId]);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

export async function ackPending(userId: string, ids: string[]) {
  if (!ids.length) return 0;
  const r = await db().query('delete from ai_pending where user_id = $1 and id = any($2::text[])', [userId, ids]);
  return r.rowCount ?? 0;
}
