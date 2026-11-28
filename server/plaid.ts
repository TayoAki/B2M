import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from 'jose';
import { PlaidClient, PlaidEnvironment } from 'plaid';
import { pool } from './db';

/**
 * Bank connections through Plaid. Access tokens are encrypted before they are stored. Only
 * posted transactions are kept (pending ones change and would show twice); the app decides
 * what each one is: already logged, a bill, not spending, or new spending for the inbox.
 */
const CLIENT_ID = process.env.PLAID_CLIENT_ID || '';
const SECRET = process.env.PLAID_SECRET || '';
const ENV = (process.env.PLAID_ENV || 'production').toLowerCase();
export const plaidReady = () => Boolean(CLIENT_ID && SECRET && pool);

let client: PlaidClient | null = null;
const plaid = () => {
  if (!plaidReady()) throw new Error('Bank connections are not set up on this server.');
  // PLAID_BASE_URL is for tests against a fake Plaid; production leaves it unset.
  client ??= new PlaidClient({
    ...(process.env.PLAID_BASE_URL ? { baseUrl: process.env.PLAID_BASE_URL } : { environment: ENV === 'sandbox' ? PlaidEnvironment.Sandbox : PlaidEnvironment.Production }),
    clientId: CLIENT_ID,
    secret: SECRET,
  });
  return client;
};

// ---- Access tokens, encrypted at rest (AES-256-GCM) ----
const tokenKey = () => {
  const material = process.env.PLAID_TOKEN_KEY || process.env.BETTER_AUTH_SECRET || 'local-development-secret-change-me-0123456789';
  return Buffer.from(hkdfSync('sha256', material, 'leftover', 'plaid-access-token', 32));
};
function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', tokenKey(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function open(sealed: string) {
  const raw = Buffer.from(sealed, 'base64');
  const d = createDecipheriv('aes-256-gcm', tokenKey(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

export async function ensurePlaidTables() {
  if (!pool) return;
  await pool.query(`
    create table if not exists plaid_item (
      item_id text primary key,
      user_id text not null references "user"(id) on delete cascade,
      access_token text not null,
      institution text,
      cursor text,
      status text not null default 'ok',
      error text,
      created_at timestamptz not null default now(),
      synced_at timestamptz
    );
    create index if not exists plaid_item_user on plaid_item(user_id);
    create table if not exists plaid_account (
      account_id text primary key,
      item_id text not null references plaid_item(item_id) on delete cascade,
      user_id text not null,
      name text not null,
      mask text,
      type text,
      subtype text,
      current_cents bigint,
      available_cents bigint,
      currency text,
      updated_at timestamptz not null default now()
    );
    create table if not exists plaid_txn (
      txn_id text primary key,
      item_id text not null references plaid_item(item_id) on delete cascade,
      user_id text not null,
      account_id text not null,
      amount_cents bigint not null,
      date text not null,
      name text not null,
      primary_cat text,
      detailed_cat text,
      currency text,
      handled boolean not null default false,
      created_at timestamptz not null default now()
    );
    create index if not exists plaid_txn_user on plaid_txn(user_id, handled);
  `);
}

function db() {
  if (!pool) throw new Error('no database');
  return pool;
}

const cents = (n: number | null | undefined) => (typeof n === 'number' ? Math.round(n * 100) : null);
const plaidMessage = (e: unknown) => {
  const body = (e as { body?: { error_code?: string; display_message?: string | null; error_message?: string } }).body;
  return { code: body?.error_code ?? 'ERROR', message: body?.display_message || body?.error_message || (e instanceof Error ? e.message : 'Plaid error') };
};

export async function linkToken(userId: string, platform: string, webhook: string) {
  const r = await plaid().link.createToken({
    user: { client_user_id: createHash('sha256').update(`leftover:${userId}`).digest('hex').slice(0, 40) },
    client_name: 'Leftover',
    products: ['transactions'],
    country_codes: ['US'],
    language: 'en',
    webhook,
    transactions: { days_requested: 90 },
    // Android apps are allowed by package name; OAuth banks on iPhone and the web need a redirect.
    ...(platform === 'android' ? { android_package_name: process.env.PLAID_ANDROID_PACKAGE || 'com.ugcmediakits.leftover' } : {}),
    // iPhone only: big banks send people back through this universal link (registered in the Plaid Dashboard). The web uses Plaid's pop-up instead.
    ...(platform === 'ios' && process.env.PLAID_REDIRECT_URI ? { redirect_uri: process.env.PLAID_REDIRECT_URI } : {}),
  } as Parameters<PlaidClient['link']['createToken']>[0]);
  return r.link_token;
}

export async function exchange(userId: string, publicToken: string, institution: string | null) {
  const r = await plaid().item.exchangePublicToken({ public_token: publicToken });
  await db().query(
    `insert into plaid_item (item_id, user_id, access_token, institution) values ($1, $2, $3, $4)
     on conflict (item_id) do update set access_token = excluded.access_token, status = 'ok', error = null`,
    [r.item_id, userId, seal(r.access_token), (institution || 'Your bank').slice(0, 80)],
  );
  await syncItem(r.item_id).catch(() => {}); // the first call activates transactions; they may not be ready yet
  return r.item_id;
}

async function refreshAccounts(itemId: string, userId: string, token: string) {
  const r = await plaid().accounts.get({ access_token: token });
  for (const a of r.accounts) {
    await db().query(
      `insert into plaid_account (account_id, item_id, user_id, name, mask, type, subtype, current_cents, available_cents, currency, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
       on conflict (account_id) do update set name = excluded.name, mask = excluded.mask, current_cents = excluded.current_cents,
         available_cents = excluded.available_cents, currency = excluded.currency, updated_at = now()`,
      [a.account_id, itemId, userId, a.official_name || a.name, a.mask, a.type, a.subtype ?? null, cents(a.balances.current), cents(a.balances.available), a.balances.iso_currency_code],
    );
  }
}

/** Pull what changed since the last sync for one bank, following Plaid's pagination rules. */
export async function syncItem(itemId: string) {
  const row = (await db().query('select user_id, access_token, cursor from plaid_item where item_id = $1', [itemId])).rows[0];
  if (!row) return;
  const token = open(row.access_token);
  const start: string | undefined = row.cursor || undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    let cursor = start;
    const added: Awaited<ReturnType<PlaidClient['transactions']['sync']>>['added'] = [];
    const removed: string[] = [];
    try {
      for (let page = 0; page < 50; page++) {
        const r = await plaid().transactions.sync({ access_token: token, cursor, count: 500 });
        added.push(...r.added, ...r.modified);
        removed.push(...r.removed.map((x) => x.transaction_id));
        cursor = r.next_cursor;
        if (!r.has_more) break;
      }
    } catch (e) {
      const { code, message } = plaidMessage(e);
      if (code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION') continue; // start again from the saved cursor
      await db().query('update plaid_item set status = $2, error = $3 where item_id = $1', [itemId, code === 'ITEM_LOGIN_REQUIRED' ? 'login' : 'error', message.slice(0, 300)]);
      throw e;
    }
    const c = await db().connect();
    try {
      await c.query('begin');
      for (const t of added) {
        if (t.pending) continue;
        await c.query(
          `insert into plaid_txn (txn_id, item_id, user_id, account_id, amount_cents, date, name, primary_cat, detailed_cat, currency)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           on conflict (txn_id) do update set amount_cents = excluded.amount_cents, date = excluded.date, name = excluded.name,
             primary_cat = excluded.primary_cat, detailed_cat = excluded.detailed_cat`,
          [t.transaction_id, itemId, row.user_id, t.account_id, Math.round(t.amount * 100), t.authorized_date || t.date, (t.merchant_name || t.name || 'Bank transaction').slice(0, 80), t.personal_finance_category?.primary ?? null, t.personal_finance_category?.detailed ?? null, t.iso_currency_code],
        );
      }
      if (removed.length) await c.query('delete from plaid_txn where txn_id = any($1::text[])', [removed]);
      await c.query(`update plaid_item set cursor = $2, status = 'ok', error = null, synced_at = now() where item_id = $1`, [itemId, cursor ?? null]);
      await c.query('commit');
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
    await refreshAccounts(itemId, row.user_id, token).catch(() => {});
    return;
  }
}

const lastSync = new Map<string, number>();
/** Sync every bank of a person, at most once a minute. */
export async function syncUser(userId: string) {
  const now = Date.now();
  if ((lastSync.get(userId) ?? 0) > now - 60_000) return;
  lastSync.set(userId, now);
  const items = (await db().query('select item_id from plaid_item where user_id = $1', [userId])).rows;
  await Promise.all(items.map((i) => syncItem(i.item_id).catch(() => {})));
}

export async function overview(userId: string) {
  const items = (await db().query('select item_id, institution, status, error, synced_at from plaid_item where user_id = $1 order by created_at', [userId])).rows;
  const accounts = (await db().query('select account_id, item_id, name, mask, type, subtype, current_cents, available_cents, currency from plaid_account where user_id = $1 order by name', [userId])).rows;
  const names = new Map(accounts.map((a) => [a.account_id, `${a.name}${a.mask ? ` ••${a.mask}` : ''}`]));
  const inbox = (
    await db().query(
      `select txn_id, item_id, account_id, amount_cents, date, name, primary_cat, detailed_cat, currency from plaid_txn
       where user_id = $1 and handled = false and date >= to_char(now() - interval '60 days', 'YYYY-MM-DD') order by date desc limit 300`,
      [userId],
    )
  ).rows;
  return {
    items: items.map((i) => ({
      id: i.item_id,
      institution: i.institution,
      status: i.status,
      error: i.error,
      syncedAt: i.synced_at,
      accounts: accounts.filter((a) => a.item_id === i.item_id).map((a) => ({ id: a.account_id, name: a.name, mask: a.mask, type: a.type, subtype: a.subtype, current: a.current_cents === null ? null : Number(a.current_cents), available: a.available_cents === null ? null : Number(a.available_cents), currency: a.currency })),
    })),
    inbox: inbox.map((t) => ({ id: t.txn_id, itemId: t.item_id, account: names.get(t.account_id) ?? 'Bank account', amountCents: Number(t.amount_cents), date: t.date, name: t.name, primary: t.primary_cat, detailed: t.detailed_cat, pending: false, currency: t.currency })),
  };
}

export async function markHandled(userId: string, ids: string[]) {
  if (!ids.length) return 0;
  const r = await db().query('update plaid_txn set handled = true where user_id = $1 and txn_id = any($2::text[])', [userId, ids]);
  return r.rowCount ?? 0;
}

/** Disconnect a bank: Plaid stops billing for it and its data is deleted here. */
export async function removeItem(userId: string, itemId: string) {
  const row = (await db().query('select access_token from plaid_item where item_id = $1 and user_id = $2', [itemId, userId])).rows[0];
  if (!row) return false;
  await plaid().item.remove({ access_token: open(row.access_token) }).catch((e) => console.error('[plaid] remove', plaidMessage(e).code));
  await db().query('delete from plaid_item where item_id = $1', [itemId]);
  return true;
}
export async function removeAll(userId: string) {
  if (!pool) return;
  const items = (await db().query('select item_id from plaid_item where user_id = $1', [userId])).rows;
  for (const i of items) await removeItem(userId, i.item_id);
}

// ---- Webhooks ----
const keys = new Map<string, JWK>();
/** Checks the Plaid-Verification JWT and that it signs exactly this body. */
export async function verifyWebhook(body: Buffer, jwt: string) {
  if (!jwt) return false;
  try {
    const header = decodeProtectedHeader(jwt);
    if (header.alg !== 'ES256' || !header.kid) return false;
    let jwk = keys.get(header.kid);
    if (!jwk) {
      const r = await plaid().webhook.getVerificationKey({ key_id: header.kid });
      jwk = r.key as unknown as JWK;
      keys.set(header.kid, jwk);
    }
    const { payload } = await jwtVerify(jwt, await importJWK(jwk, 'ES256'), { algorithms: ['ES256'], maxTokenAge: '5 min' });
    const want = Buffer.from(String(payload.request_body_sha256 || ''), 'utf8');
    const got = Buffer.from(createHash('sha256').update(body).digest('hex'), 'utf8');
    return want.length === got.length && timingSafeEqual(want, got);
  } catch {
    return false;
  }
}

export async function onWebhook(body: { webhook_type?: string; webhook_code?: string; item_id?: string }) {
  if (body.webhook_type === 'TRANSACTIONS' && body.item_id) await syncItem(body.item_id).catch(() => {});
  if (body.webhook_type === 'ITEM' && body.item_id && (body.webhook_code === 'ERROR' || body.webhook_code === 'PENDING_EXPIRATION' || body.webhook_code === 'PENDING_DISCONNECT')) {
    await db().query(`update plaid_item set status = 'login' where item_id = $1`, [body.item_id]);
  }
}

/** Balances for the AI: what each account holds. */
export async function balances(userId: string) {
  if (!pool) return [];
  const r = await db().query(
    `select a.name, a.mask, a.type, a.subtype, a.current_cents, a.available_cents, a.currency, i.institution, a.updated_at
     from plaid_account a join plaid_item i on i.item_id = a.item_id where a.user_id = $1 order by i.institution, a.name`,
    [userId],
  );
  return r.rows;
}
