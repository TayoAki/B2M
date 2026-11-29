// Serves the web build, the crypto price API, shared budgets, accounts, budget sync and the MCP
// server that AI apps connect to. Run with `tsx server/index.ts` (npm run serve:web).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider';
import { requireMcpAuth } from '@better-auth/mcp';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { APPLE_BUNDLE, auth, BASE, MCP_URL, migrate, PORT, redeemCode, sessionOf, userOf } from './auth';
import * as Mfa from './mfa';
import * as Insights from './insights';
import { validTz } from './budget';
import { ackPending, ensureTables, getPending, getRow, pool, putState, setAiWrite } from './db';
import { DEV_INBOX, devMail, emailReady, inbox } from './email';
import * as Subs from './subscribers';
import { mcpHandler } from './mcp';
import * as Bank from './plaid';
import { shell as adminShell, adminBlogEdit, adminBlogList, adminDashboard, adminDeniedPage, adminEnrollPage, adminMfaPage, consentPage, linkPage, resumeUrl, signInPage } from './pages';
import * as Admin from './admin';
import * as Blog from './blog';
import * as Tools from './tools';
import * as Teardowns from './teardowns';
import { runTrends, scheduleTrends, trendsReady } from './trends';

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const CG = 'https://api.coingecko.com/api/v3';
const KEY = process.env.COINGECKO_API_KEY; // optional demo or pro key

type Req = http.IncomingMessage;
type Res = http.ServerResponse;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.map': 'application/json',
};
const VS = new Set(['usd', 'eur', 'gbp', 'jpy', 'inr', 'sek', 'brl', 'aud', 'cad']);
const ID = /^[a-z0-9-]{1,80}$/;

// Prices are cached per coin and currency for a minute, so many users cost one upstream call.
const PRICE_TTL = 60 * 1000;
const SEARCH_TTL = 60 * 60 * 1000;
const priceCache = new Map<string, { price: number; change24h: number | null; at: number }>();
const searchCache = new Map<string, { coins: unknown[]; at: number }>();

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function cg(pathAndQuery: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(CG + pathAndQuery, {
      signal: ctrl.signal,
      headers: { accept: 'application/json', ...(KEY ? { 'x-cg-demo-api-key': KEY } : {}) },
    });
    if (!res.ok) throw new HttpError(res.status === 429 ? 429 : 502, 'upstream ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Same-origin pages and the app need no CORS; the Expo dev server on another port does.
const DEV_ORIGINS = process.env.NODE_ENV === 'production' ? [] : ['http://localhost:8081'];
function cors(req: Req): Record<string, string> {
  const origin = String(req.headers.origin || '');
  if (DEV_ORIGINS.includes(origin)) return { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'origin' };
  return {};
}

function send(res: Res, status: number, body: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}
// The public price and shared-budget APIs are open to any origin, as before.
const sendOpen = (res: Res, status: number, body: unknown) => send(res, status, body, { 'access-control-allow-origin': '*' });

function html(res: Res, body: string, status = 200) {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'",
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

async function prices(url: URL, res: Res) {
  const vs = (url.searchParams.get('vs') || 'usd').toLowerCase();
  const ids = [...new Set((url.searchParams.get('ids') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!VS.has(vs) || !ids.length || ids.length > 50 || !ids.every((i) => ID.test(i))) return sendOpen(res, 400, { error: 'bad request' });
  const now = Date.now();
  const need = ids.filter((id) => !((priceCache.get(`${id}:${vs}`)?.at ?? 0) > now - PRICE_TTL));
  if (need.length) {
    try {
      const data = await cg(`/simple/price?ids=${need.join(',')}&vs_currencies=${vs}&include_24hr_change=true`);
      for (const id of need) {
        const d = data[id];
        if (d && typeof d[vs] === 'number') priceCache.set(`${id}:${vs}`, { price: d[vs], change24h: d[`${vs}_24h_change`] ?? null, at: now });
      }
    } catch (e) {
      // Serve what is cached, even if old, rather than nothing.
      if (!ids.some((id) => priceCache.has(`${id}:${vs}`))) return sendOpen(res, (e as HttpError).status || 502, { error: 'prices unavailable' });
    }
  }
  const out: Record<string, { price: number; change24h: number | null }> = {};
  let at = now;
  for (const id of ids) {
    const c = priceCache.get(`${id}:${vs}`);
    if (c) {
      out[id] = { price: c.price, change24h: c.change24h };
      at = Math.min(at, c.at);
    }
  }
  sendOpen(res, 200, { prices: out, at, source: 'CoinGecko' });
}

async function search(url: URL, res: Res) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 40);
  if (q.length < 2) return sendOpen(res, 200, { coins: [] });
  const hit = searchCache.get(q);
  if (hit && hit.at > Date.now() - SEARCH_TTL) return sendOpen(res, 200, { coins: hit.coins });
  try {
    const data = await cg(`/search?query=${encodeURIComponent(q)}`);
    const coins = (data.coins || []).slice(0, 12).map((c: { id: string; symbol?: string; name: string; market_cap_rank?: number }) => ({ id: c.id, symbol: String(c.symbol || '').toUpperCase(), name: c.name, rank: c.market_cap_rank ?? null }));
    if (searchCache.size > 2000) searchCache.clear();
    searchCache.set(q, { coins, at: Date.now() });
    sendOpen(res, 200, { coins });
  } catch (e) {
    sendOpen(res, (e as HttpError).status || 502, { error: 'search unavailable' });
  }
}

// ---- Shared budgets ----
// Each household is a list of end-to-end encrypted events. The server cannot read them: it only
// stores them in order and hands back what a phone has not seen. Writes and reads need the token
// that both phones derive from the household key.
// Railway mounts a persistent volume at /data; locally the data folder sits next to the project.
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(ROOT, 'data'));
const H_DIR = path.join(DATA_DIR, 'households');
fs.mkdirSync(H_DIR, { recursive: true });
const HID = /^[a-f0-9]{32}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const MAX_ITEM = 4096; // bytes of base64 per event
const MAX_EVENTS = 20000;
type HouseholdFile = { token: string; items: { seq: number; data: string; at: number }[]; createdAt: number };
const households = new Map<string, HouseholdFile>();

// A deleted household leaves a marker, so the other phone learns it is gone instead of starting over.
const deletedFile = (id: string) => path.join(H_DIR, `${id}.deleted`);
const isDeleted = (id: string) => fs.existsSync(deletedFile(id));

function loadHousehold(id: string) {
  if (households.has(id)) return households.get(id)!;
  const file = path.join(H_DIR, `${id}.json`);
  const h: HouseholdFile | null = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (h) households.set(id, h);
  return h;
}
function saveHousehold(id: string, h: HouseholdFile) {
  const file = path.join(H_DIR, `${id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(h));
  fs.renameSync(tmp, file); // atomic, so a crash never leaves half a file
  households.set(id, h);
}

// A little rate limiting per address, so one client cannot flood the stores.
const hits = new Map<string, { n: number; reset: number }>();
const ipOf = (req: Req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
function limited(req: Req, bucket = 'h', max = 240) {
  const key = `${bucket}:${ipOf(req)}`;
  const now = Date.now();
  const h = hits.get(key) || { n: 0, reset: now + 60000 };
  if (now > h.reset) {
    h.n = 0;
    h.reset = now + 60000;
  }
  h.n++;
  hits.set(key, h);
  if (hits.size > 50000) hits.clear();
  return h.n > max;
}

function readRaw(req: Req, limit = 300000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'too big'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readBody(req: Req, limit = 300000): Promise<Record<string, unknown>> {
  const raw = await readRaw(req, limit);
  try {
    return JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'bad json');
  }
}

async function householdApi(req: Req, res: Res, url: URL, id: string, rest: string) {
  if (!HID.test(id)) return sendOpen(res, 400, { error: 'bad id' });
  const token = String(req.headers['x-token'] || '');
  if (!TOKEN.test(token)) return sendOpen(res, 401, { error: 'no token' });
  if (limited(req)) return sendOpen(res, 429, { error: 'slow down' });
  if (isDeleted(id)) return sendOpen(res, 410, { error: 'deleted' });
  let h = loadHousehold(id);
  if (h && h.token !== token) return sendOpen(res, 403, { error: 'not allowed' });

  // Delete it for both phones: the encrypted events go, a marker stays.
  if (rest === '' && req.method === 'DELETE') {
    const file = path.join(H_DIR, `${id}.json`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    households.delete(id);
    fs.writeFileSync(deletedFile(id), JSON.stringify({ at: Date.now() }));
    return sendOpen(res, 200, { deleted: true });
  }

  if (rest === '/events' && req.method === 'POST') {
    let body;
    try {
      body = await readBody(req);
    } catch (e) {
      return sendOpen(res, (e as HttpError).status || 400, { error: (e as Error).message });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50 || !items.every((x) => typeof x === 'string' && x.length <= MAX_ITEM && /^[A-Za-z0-9+/=_-]+$/.test(x))) {
      return sendOpen(res, 400, { error: 'bad items' });
    }
    if (!h) h = { token, items: [], createdAt: Date.now() };
    if (h.items.length + items.length > MAX_EVENTS) return sendOpen(res, 507, { error: 'household is full' });
    let seq = h.items.length ? h.items[h.items.length - 1].seq : 0;
    for (const data of items as string[]) h.items.push({ seq: ++seq, data, at: Date.now() });
    saveHousehold(id, h);
    return sendOpen(res, 200, { seq });
  }
  if (rest === '/events' && req.method === 'GET') {
    if (!h) return sendOpen(res, 200, { items: [], seq: 0 });
    const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
    const items = h.items.filter((x) => x.seq > after).slice(0, 500).map(({ seq, data }) => ({ seq, data }));
    const seq = items.length ? items[items.length - 1].seq : after;
    return sendOpen(res, 200, { items, seq });
  }
  return sendOpen(res, 404, { error: 'not found' });
}

// ---- Node <-> Fetch, for Better Auth's metadata helpers and the MCP handler ----
async function toRequest(req: Req, body?: Buffer) {
  const headers = fromNodeHeaders(req.headers);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(new URL(req.url || '/', BASE), {
    method: req.method,
    headers,
    body: hasBody ? new Uint8Array(body ?? (await readRaw(req, 4 * 1024 * 1024))) : undefined,
  });
}
async function sendResponse(res: Res, r: Response, extra: Record<string, string> = {}) {
  const headers: Record<string, string | string[]> = { ...extra };
  r.headers.forEach((v, k) => {
    if (k === 'set-cookie') return;
    headers[k] = v;
  });
  const cookies = r.headers.getSetCookie?.() ?? [];
  if (cookies.length) headers['set-cookie'] = cookies;
  res.writeHead(r.status, headers);
  if (!r.body) return void res.end();
  const reader = r.body.getReader();
  res.on('close', () => reader.cancel().catch(() => {}));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

// ---- Accounts and sync ----
const authNode = toNodeHandler(auth);
const serverMeta = oauthProviderAuthServerMetadata(auth);
const openIdMeta = oauthProviderOpenIdConfigMetadata(auth);

/** The signed-in person; the app sends its stored cookie, the web app the browser's. */
async function me(req: Req) {
  return userOf(fromNodeHeaders(req.headers));
}

const MAX_STATE = 2_000_000; // bytes; years of spending fit in a fraction of this

async function meApi(req: Req, res: Res, url: URL, rest: string) {
  const c = cors(req);
  if (!pool) return send(res, 503, { error: 'accounts are not set up on this server' }, c);
  if (limited(req, 'me', 300)) return send(res, 429, { error: 'slow down' }, c);
  const user = await me(req);
  if (!user) return send(res, 401, { error: 'signed out' }, c);

  if (rest === '' && req.method === 'GET') {
    const row = await getRow(user.id);
    return send(res, 200, { user: { id: user.id, email: user.email, name: user.name }, synced: !!row, rev: row?.rev ?? 0, updatedAt: row?.updated_at ?? null, aiWrite: row?.ai_write ?? false, mcpUrl: MCP_URL }, c);
  }
  if (rest === '/state' && req.method === 'GET') {
    const row = await getRow(user.id);
    const pending = await getPending(user.id);
    if (!row) return send(res, 200, { state: null, rev: 0, aiWrite: false, pending: [] }, c);
    const { _shared, ...state } = row.state as Record<string, unknown>;
    void _shared;
    return send(res, 200, { state, rev: row.rev, updatedAt: row.updated_at, aiWrite: row.ai_write, pending: pending.map((p) => ({ id: p.id, kind: p.kind, payload: p.payload, source: p.source, at: p.created_at })) }, c);
  }
  if (rest === '/state' && req.method === 'PUT') {
    const body = await readBody(req, MAX_STATE);
    const state = body.state as Record<string, unknown> | undefined;
    if (!state || typeof state !== 'object' || !state.settings || !Array.isArray(state.expenses)) return send(res, 400, { error: 'bad state' }, c);
    // The shared budget's key and token never leave the phones.
    const clean = { ...state, household: null, _shared: Array.isArray(body.shared) ? body.shared.slice(0, 5000) : [] };
    const r = await putState(user.id, clean as unknown as { expenses: { id: string }[] }, validTz(body.tz));
    return send(res, 200, { rev: r.rev, updatedAt: r.updated_at }, c);
  }
  if (rest === '/ack' && req.method === 'POST') {
    const body = await readBody(req);
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 500) : [];
    return send(res, 200, { acked: await ackPending(user.id, ids) }, c);
  }
  if (rest === '/ai' && req.method === 'PUT') {
    const body = await readBody(req);
    const on = await setAiWrite(user.id, body.write === true);
    if (on === null) return send(res, 409, { error: 'sync your budget first' }, c);
    return send(res, 200, { aiWrite: on }, c);
  }
  // Personalised insights from Claude, only for people who turned them on.
  if (rest === '/insights') {
    if (!Insights.insightsReady()) return send(res, 200, { available: false, on: false, insights: null }, c);
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const on = await Insights.setInsightsOn(user.id, body.on === true);
      if (on === null) return send(res, 409, { error: 'sync your budget first' }, c);
      return send(res, 200, { available: true, on }, c);
    }
    const on = await Insights.insightsOn(user.id);
    if (!on) return send(res, 200, { available: true, on: false, insights: null }, c);
    if (req.method === 'POST' && limited(req, 'insights', 10)) return send(res, 429, { error: 'slow down' }, c);
    const r = await Insights.insightsFor(user.id, req.method === 'POST');
    return send(res, 200, { available: true, on: true, ...r }, c);
  }
  // AI apps this person connected, and disconnecting one.
  const headers = fromNodeHeaders(req.headers);
  if (rest === '/connections' && req.method === 'GET') {
    const consents = (await auth.api.getOAuthConsents({ headers })) as { id: string; clientId: string; scopes: string[] | string; createdAt: string | Date }[];
    const ctx = await auth.$context;
    const list = await Promise.all(
      consents.map(async (x) => {
        const client = (await ctx.adapter.findOne({ model: 'oauthClient', where: [{ field: 'clientId', value: x.clientId }] })) as { name?: string; uri?: string } | null;
        return { id: x.id, name: client?.name || 'An AI app', site: client?.uri, since: x.createdAt };
      }),
    );
    return send(res, 200, { connections: list }, c);
  }
  const del = rest.match(/^\/connections\/([^/]+)$/);
  if (del && req.method === 'DELETE') {
    const id = decodeURIComponent(del[1]);
    const consents = (await auth.api.getOAuthConsents({ headers })) as { id: string; clientId: string }[];
    const found = consents.find((x) => x.id === id);
    if (!found) return send(res, 404, { error: 'not found' }, c);
    await auth.api.deleteOAuthConsent({ headers, body: { id } });
    // Also end the AI app's sign-in, so it cannot keep refreshing its access.
    const ctx = await auth.$context;
    await ctx.adapter.deleteMany({ model: 'oauthRefreshToken', where: [{ field: 'userId', value: user.id }, { field: 'clientId', value: found.clientId }] }).catch(() => {});
    await ctx.adapter.deleteMany({ model: 'oauthAccessToken', where: [{ field: 'userId', value: user.id }, { field: 'clientId', value: found.clientId }] }).catch(() => {});
    return send(res, 200, { deleted: true }, c);
  }
  return send(res, 404, { error: 'not found' }, c);
}

// ---- Bank connections (Plaid) ----
async function bankApi(req: Req, res: Res, rest: string) {
  const c = cors(req);
  if (!pool) return send(res, 503, { error: 'accounts are not set up on this server' }, c);
  if (limited(req, 'bank', 120)) return send(res, 429, { error: 'slow down' }, c);
  const sess = await sessionOf(fromNodeHeaders(req.headers));
  if (!sess) return send(res, 401, { error: 'signed out' }, c);
  const user = sess.user;
  // Opening Plaid Link, saving a bank and removing one need two-step verification first.
  const needsStepUp = (rest === '/link-token' || rest === '/exchange' || rest.startsWith('/items/')) && req.method !== 'GET';
  if (needsStepUp && !(await Mfa.stepUpOk(sess.sessionId))) {
    const st = await Mfa.status(user.id, sess.sessionId);
    return send(res, 403, { error: 'Confirm it is you first.', mfa: st.enrolled ? 'verify' : 'enroll' }, c);
  }
  if (!Bank.plaidReady()) return send(res, 200, { configured: false, items: [], inbox: [] }, c);
  const fail = (e: unknown) => {
    const body = (e as { body?: { display_message?: string | null; error_code?: string } }).body;
    console.error('[plaid]', body?.error_code ?? (e as Error).message);
    return send(res, 502, { error: body?.display_message || 'The bank connection did not answer. Try again in a minute.' }, c);
  };
  try {
    if (rest === '' && req.method === 'GET') return send(res, 200, { configured: true, ...(await Bank.overview(user.id)) }, c);
    if (rest === '/link-token' && req.method === 'POST') {
      const body = await readBody(req, 2000);
      return send(res, 200, { linkToken: await Bank.linkToken(user.id, String(body.platform || 'ios'), `${BASE}/api/plaid/webhook`) }, c);
    }
    if (rest === '/exchange' && req.method === 'POST') {
      const body = await readBody(req, 4000);
      if (typeof body.publicToken !== 'string') return send(res, 400, { error: 'no token' }, c);
      await Bank.exchange(user.id, body.publicToken, typeof body.institution === 'string' ? body.institution : null);
      return send(res, 200, { configured: true, ...(await Bank.overview(user.id)) }, c);
    }
    if (rest === '/sync' && req.method === 'POST') {
      await Bank.syncUser(user.id);
      return send(res, 200, { configured: true, ...(await Bank.overview(user.id)) }, c);
    }
    if (rest === '/handled' && req.method === 'POST') {
      const body = await readBody(req, 100000);
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 1000) : [];
      return send(res, 200, { handled: await Bank.markHandled(user.id, ids) }, c);
    }
    const del = rest.match(/^\/items\/([^/]+)$/);
    if (del && req.method === 'DELETE') {
      const ok = await Bank.removeItem(user.id, decodeURIComponent(del[1]));
      return ok ? send(res, 200, { configured: true, ...(await Bank.overview(user.id)) }, c) : send(res, 404, { error: 'not found' }, c);
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return fail(e);
  }
  return send(res, 404, { error: 'not found' }, c);
}

// ---- Two-step verification ----
/** /admin: sign in, be on ADMIN_EMAILS, and enter the authenticator code (good for 12 hours). */
async function adminGate(req: Req, res: Res, back: string) {
  if (!pool) return void html(res, 'Accounts are not set up on this server.', 503);
  const sess = await sessionOf(fromNodeHeaders(req.headers));
  if (!sess) return void html(res, signInPage(back, 'Sign in to the admin', 'Use your admin email. We will send a sign-in link and a code.'));
  if (!Admin.isAdmin(sess.user.email)) return void html(res, adminDeniedPage(sess.user.email), 403);
  const st = await Mfa.status(sess.user.id, sess.sessionId);
  // The iPhone's device key can't sign on a web page, so the admin needs an authenticator app.
  if (!st.authenticator) return void html(res, adminEnrollPage());
  if (!(await Admin.adminOk(sess.sessionId))) return void html(res, adminMfaPage());
  return sess;
}

async function adminPage(req: Req, res: Res) {
  const sess = await adminGate(req, res, '/admin');
  if (sess) html(res, adminDashboard(sess.user.email, await Admin.overview(), process.env.UMAMI_URL || ''));
}

async function adminBlogPage(req: Req, res: Res, slug: string) {
  const sess = await adminGate(req, res, '/admin/blog');
  if (!sess) return;
  if (!slug) {
    const last = (await pool!.query('select day, note, drafts from blog_run order by day desc limit 1')).rows[0] ?? null;
    return html(res, adminBlogList(await Blog.listDbPosts(), last, trendsReady()));
  }
  const p = await Blog.getDbPost(slug);
  if (!p) return html(res, 'Not found', 404);
  html(res, adminBlogEdit(p, Blog.md(p.body)));
}

/** Admin blog actions. JSON only, same origin only, same admin checks as the pages. */
async function adminBlogApi(req: Req, res: Res, slug: string) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const origin = String(req.headers.origin || '');
  if (origin && origin !== BASE && !(process.env.TRUSTED_ORIGINS || '').split(',').includes(origin)) return send(res, 403, { error: 'bad origin' });
  if (!pool) return send(res, 503, { error: 'no database' });
  const sess = await sessionOf(fromNodeHeaders(req.headers));
  if (!sess || !Admin.isAdmin(sess.user.email) || !(await Admin.adminOk(sess.sessionId))) return send(res, 403, { error: 'Sign in to the admin again.' });
  if (slug === 'run') return send(res, 200, await runTrends(true));
  const p = await Blog.getDbPost(slug);
  if (!p) return send(res, 404, { error: 'not found' });
  const body = await readBody(req, 200_000);
  const str = (k: string, max: number) => (typeof body[k] === 'string' ? (body[k] as string).slice(0, max) : '');
  const title = str('title', 140).trim() || p.title;
  const description = str('description', 220).trim();
  const text = str('body', 120_000) || p.body;
  let next = p.slug;
  const wanted = str('newSlug', 90).trim();
  if (p.status !== 'published' && wanted && wanted !== p.slug) {
    if (!Blog.slugOk(wanted)) return send(res, 400, { error: 'Web address: lowercase words and hyphens only.' });
    if ((await Blog.usedSlugs()).has(wanted)) return send(res, 400, { error: 'That web address is taken.' });
    next = wanted;
  }
  const action = str('action', 20);
  const status = action === 'publish' ? 'published' : action === 'unpublish' ? 'draft' : action === 'reject' ? 'rejected' : p.status;
  await pool.query(
    `update blog_post set slug = $2, title = $3, description = $4, body = $5, status = $6, updated_at = now(),
       published_at = case when $6 = 'published' and published_at is null then now() else published_at end
     where slug = $1`,
    [p.slug, next, title, description, text, status],
  );
  send(res, 200, { ok: true, slug: next, status });
}

function blogHtml(res: Res, page: string, status = 200) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-frame-options': 'DENY' });
  res.end(UMAMI_TAG ? page.replace('</head>', `${UMAMI_TAG}</head>`) : page);
}

async function blogRoute(p: string, res: Res) {
  if (p === '/robots.txt') return void (res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }), res.end(Blog.robots()));
  if (p === '/sitemap.xml') return void (res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=900' }), res.end(Blog.sitemap(await Blog.allPosts())));
  if (p === '/rss.xml') return void (res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=900' }), res.end(Blog.rss(await Blog.allPosts())));
  if (p === '/tools') return blogHtml(res, Tools.toolsIndex());
  const tool = Tools.toolPage(p);
  if (tool) return blogHtml(res, tool);
  if (p === '/blog') return blogHtml(res, Blog.indexPage(await Blog.allPosts()));
  const m = p.match(/^\/blog\/([a-z0-9-]+)$/);
  if (m) {
    const all = await Blog.allPosts();
    const post = all.find((x) => x.slug === m[1]);
    if (post) return blogHtml(res, Blog.postPage(post, Blog.relatedTo(post, all)));
    return blogHtml(res, Blog.shell({ title: 'Not found | Leftover', description: '', path: p, noindex: true, body: '<h1>That page isn\'t here</h1><p><a href="/blog">See all posts</a></p>' }), 404);
  }
  return false;
}

async function mfaApi(req: Req, res: Res, rest: string) {
  const c = cors(req);
  if (!pool) return send(res, 503, { error: 'accounts are not set up on this server' }, c);
  if (limited(req, 'mfa', 60)) return send(res, 429, { error: 'Too many tries. Wait a minute.' }, c);
  const sess = await sessionOf(fromNodeHeaders(req.headers));
  if (!sess) return send(res, 401, { error: 'signed out' }, c);
  const { user, sessionId } = sess;
  const body = req.method === 'POST' ? await readBody(req, 4000) : {};
  const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : '');
  const wrong = () => send(res, 400, { error: 'That did not work. Try again.' }, c);
  switch (`${req.method} ${rest}`) {
    case 'GET ':
      return send(res, 200, await Mfa.status(user.id, sessionId), c);
    case 'POST /device/enroll': {
      const r = await Mfa.enrollDevice(user.id, sessionId, str('secret'), str('name'));
      return 'error' in r ? send(res, 403, r, c) : send(res, 200, r, c);
    }
    case 'POST /challenge':
      return send(res, 200, { challenge: await Mfa.challenge(user.id, sessionId) }, c);
    case 'POST /device/verify':
      return (await Mfa.verifyDevice(user.id, sessionId, str('signature'))) ? send(res, 200, { ok: true }, c) : wrong();
    case 'POST /authenticator/setup': {
      const r = await Mfa.setupAuthenticator(user.id, sessionId, user.email);
      return 'error' in r ? send(res, 403, r, c) : send(res, 200, r, c);
    }
    case 'POST /authenticator/confirm': {
      const r = await Mfa.confirmAuthenticator(user.id, sessionId, str('code'));
      return 'error' in r ? send(res, 400, r, c) : send(res, 200, r, c);
    }
    case 'POST /authenticator/verify':
      return (await Mfa.verifyAuthenticator(user.id, sessionId, str('code'))) ? send(res, 200, { ok: true }, c) : wrong();
    case 'POST /backup/verify':
      return (await Mfa.verifyBackupCode(user.id, sessionId, str('code'))) ? send(res, 200, { ok: true }, c) : wrong();
    case 'POST /remove': {
      const m = str('method');
      if (m !== 'device' && m !== 'authenticator') return send(res, 400, { error: 'bad method' }, c);
      const r = await Mfa.removeMethod(user.id, sessionId, m);
      return 'error' in r ? send(res, 403, r, c) : send(res, 200, r, c);
    }
  }
  return send(res, 404, { error: 'not found' }, c);
}

// ---- MCP ----
const mcpProtected = requireMcpAuth(
  auth,
  async (request, claims) => {
    const userId = String(claims.sub || '');
    if (!userId) return new Response(JSON.stringify({ error: 'no user' }), { status: 401 });
    return mcpHandler.fetch(request, {
      authInfo: { token: '', clientId: String(claims.azp || claims.client_id || ''), scopes: String(claims.scope || '').split(' ').filter(Boolean), extra: { userId, clientName: String(claims.azp || claims.client_id || 'AI') } },
    });
  },
  { resource: MCP_URL },
);

// ---- Static files ----
const UMAMI_TAG =
  process.env.UMAMI_SCRIPT_URL && /^[0-9a-f-]{36}$/i.test(process.env.UMAMI_WEBSITE_ID || '')
    ? `<script defer src="${encodeURI(process.env.UMAMI_SCRIPT_URL)}" data-website-id="${process.env.UMAMI_WEBSITE_ID}" data-domains="${new URL(BASE).hostname}"></script>`
    : '';

function serveFile(url: URL, res: Res) {
  const rel = decodeURIComponent(url.pathname);
  if (rel.includes('\0')) return send(res, 400, { error: 'bad path' });
  const safe = path.normalize(rel).replace(/^([/\\])+/, '');
  let file = path.join(DIST, safe);
  if (!file.startsWith(DIST)) return send(res, 400, { error: 'bad path' });
  const candidates = [file, file + '.html', path.join(file, 'index.html')];
  file = candidates.find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) || path.join(DIST, 'index.html');
  const ext = path.extname(file);
  const immutable = file.includes(`${path.sep}_expo${path.sep}static${path.sep}`) || file.includes(`${path.sep}assets${path.sep}`);
  if (ext === '.html' && UMAMI_TAG) {
    // Umami web analytics (no cookies): added to the web app's pages when UMAMI_SCRIPT_URL and UMAMI_WEBSITE_ID are set.
    res.writeHead(200, { 'content-type': TYPES[ext], 'cache-control': 'no-cache' });
    return void res.end(fs.readFileSync(file, 'utf8').replace('</head>', `${UMAMI_TAG}</head>`));
  }
  res.writeHead(200, {
    'content-type': TYPES[ext] || 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

const WELL_KNOWN_AS = new Set(['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/api/auth']);
const WELL_KNOWN_OIDC = new Set(['/.well-known/openid-configuration', '/.well-known/openid-configuration/api/auth']);

async function route(req: Req, res: Res) {
  const url = new URL(req.url || '/', 'http://local');
  const p = url.pathname;

  if (p.startsWith('/api/auth/')) {
    if (!pool) return send(res, 503, { error: 'accounts are not set up on this server' });
    const c = cors(req);
    for (const [k, v] of Object.entries(c)) res.setHeader(k, v);
    if (req.method === 'OPTIONS') return send(res, 204, {}, { ...c, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, authorization, cookie, expo-origin' });
    return authNode(req, res);
  }
  if (req.method === 'OPTIONS') {
    const c = cors(req);
    return send(res, 204, {}, { 'access-control-allow-origin': c['access-control-allow-origin'] || '*', ...c, 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-allow-headers': '*' });
  }

  // OAuth discovery, at the places MCP clients look.
  if (WELL_KNOWN_AS.has(p)) return sendResponse(res, await serverMeta(await toRequest(req)), { 'access-control-allow-origin': '*' });
  if (WELL_KNOWN_OIDC.has(p)) return sendResponse(res, await openIdMeta(await toRequest(req)), { 'access-control-allow-origin': '*' });
  if (p.startsWith('/.well-known/oauth-protected-resource')) {
    // The MCP plugin answers this inside Better Auth's handler.
    return sendResponse(res, await auth.handler(await toRequest(req)), { 'access-control-allow-origin': '*' });
  }

  if (p === '/mcp') {
    if (!pool) return send(res, 503, { error: 'accounts are not set up on this server' });
    if (limited(req, 'mcp', 600)) return send(res, 429, { error: 'slow down' });
    return sendResponse(res, await mcpProtected(await toRequest(req)), { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'www-authenticate, mcp-session-id' });
  }

  const mfaMatch = p.match(/^\/api\/mfa(\/.*)?$/);
  if (mfaMatch) return mfaApi(req, res, mfaMatch[1] ?? '');
  const bankMatch = p.match(/^\/api\/bank(\/.*)?$/);
  if (bankMatch) return bankApi(req, res, bankMatch[1] ?? '');
  if (p === '/api/plaid/webhook' && req.method === 'POST') {
    const raw = await readRaw(req, 100000);
    if (!Bank.plaidReady() || !(await Bank.verifyWebhook(raw, String(req.headers['plaid-verification'] || '')))) return send(res, 401, { error: 'not verified' });
    let body = {};
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      return send(res, 400, { error: 'bad json' });
    }
    void Bank.onWebhook(body).catch((e) => console.error('[plaid webhook]', e));
    return send(res, 200, { ok: true });
  }

  const meMatch = p.match(/^\/api\/me(\/.*)?$/);
  if (meMatch) return meApi(req, res, url, meMatch[1] ?? '');

  if (p === '/api/account') return send(res, 200, { accounts: !!pool, email: emailReady(), bank: Bank.plaidReady(), insights: Insights.insightsReady(), mcpUrl: MCP_URL }, { ...cors(req), 'access-control-allow-origin': cors(req)['access-control-allow-origin'] || '*' });
  if (p === '/api/signin/code' && req.method === 'POST') {
    if (limited(req, 'code', 20)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
    const body = await readBody(req, 2000);
    const token = typeof body.email === 'string' && typeof body.code === 'string' ? redeemCode(body.email, body.code) : null;
    if (!token) return send(res, 400, { error: 'That code did not work. Check the newest email, or ask for a new one.' }, cors(req));
    return send(res, 200, { token }, cors(req));
  }
  if (p === '/api/dev/inbox' && DEV_INBOX) return send(res, 200, { inbox, mail: devMail }, cors(req));
  // One-click unsubscribe from mail apps (List-Unsubscribe-Post).
  if (p === '/api/unsubscribe' && req.method === 'POST') return send(res, 200, { ok: await Subs.unsubscribe(url.searchParams.get('t') || '') });
  if (p === '/api/story' && req.method === 'POST') {
    if (limited(req, 'story', 4)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
    const origin = String(req.headers.origin || '');
    if (origin && origin !== BASE && !(process.env.TRUSTED_ORIGINS || '').split(',').includes(origin)) return send(res, 403, { error: 'bad origin' });
    const b = await readBody(req, 12000);
    const r = await Teardowns.saveStory(b).catch(() => ({ error: 'Could not send right now. Try again later.' }));
    if ('ok' in r && b.course === true && typeof b.email === 'string') await Subs.subscribe(b.email, 'teardown', '/share-your-paycheck').catch(() => {});
    return send(res, 'error' in r ? 400 : 200, r);
  }
  const storyApi = p.match(/^\/api\/admin\/story\/(\d+)$/);
  if (storyApi && req.method === 'POST') {
    const origin = String(req.headers.origin || '');
    if (origin && origin !== BASE) return send(res, 403, { error: 'bad origin' });
    const sess = await sessionOf(fromNodeHeaders(req.headers));
    if (!pool || !sess || !Admin.isAdmin(sess.user.email) || !(await Admin.adminOk(sess.sessionId))) return send(res, 403, { error: 'Sign in to the admin again.' });
    const r = await Teardowns.draftTeardown(Number(storyApi[1]));
    return send(res, 'error' in r ? 400 : 200, r);
  }
  if (p === '/api/subscribe' && req.method === 'POST') {
    if (limited(req, 'subscribe', 6)) return send(res, 429, { error: 'Too many tries. Wait a minute.' });
    const origin = String(req.headers.origin || '');
    if (origin && origin !== BASE && !(process.env.TRUSTED_ORIGINS || '').split(',').includes(origin)) return send(res, 403, { error: 'bad origin' });
    const b = await readBody(req, 2000);
    const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '');
    try {
      const r = await Subs.subscribe(str('email'), str('source'), str('page'));
      return send(res, 'error' in r ? 400 : 200, r);
    } catch (e) {
      console.error('[subscribe]', e instanceof Error ? e.message : e);
      return send(res, 500, { error: 'Could not sign up right now. Try again later.' });
    }
  }

  const blogApi = p.match(/^\/api\/admin\/blog\/([a-z0-9-]+)$/);
  if (blogApi) return adminBlogApi(req, res, blogApi[1]);
  const hm = p.match(/^\/api\/h\/([^/]+)(\/.*)?$/);
  if (hm) return householdApi(req, res, url, hm[1], hm[2] ?? '');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
  if (p === '/api/health') return sendOpen(res, 200, { ok: true });
  if (p === '/api/crypto/prices') return prices(url, res);
  if (p === '/api/crypto/search') return search(url, res);
  if (p.startsWith('/api/')) return send(res, 404, { error: 'not found' });

  if (p === '/admin' || p === '/admin/') return adminPage(req, res);
  if (p === '/admin/stories') {
    const sess = await adminGate(req, res, '/admin/stories');
    if (sess) html(res, Teardowns.storiesAdmin(await Teardowns.listStories(), (t, b, sc) => adminShell(t, b, sc, true)));
    return;
  }
  if (p === '/share-your-paycheck') return blogHtml(res, Teardowns.sharePage());
  const adminBlog = p.match(/^\/admin\/blog(?:\/([a-z0-9-]+))?\/?$/);
  if (adminBlog) return adminBlogPage(req, res, adminBlog[1] ?? '');
  const bp = p.length > 1 ? p.replace(/\/$/, '') : p;
  if (/^\/(blog|tools|robots\.txt|sitemap\.xml|rss\.xml)/.test(bp) && (await blogRoute(bp, res)) !== false) return;
  if (p === '/unsubscribe') {
    const t = url.searchParams.get('t') || '';
    const ok = await Subs.unsubscribe(t);
    return blogHtml(res, Blog.shell({ title: 'Unsubscribed | Leftover', description: '', path: '/unsubscribe', noindex: true, body: ok ? '<h1>You are unsubscribed</h1><p>You will not get any more emails from Leftover. Changed your mind? Sign up again on any page of the blog.</p>' : '<h1>That link did not work</h1><p>It may be old. Reply to any Leftover email and we will take you off the list.</p>' }));
  }
  if (p === '/oauth/sign-in') return html(res, signInPage(await resumeUrl(url.search, (await auth.$context).secret)));
  if (p === '/oauth/consent') return html(res, consentPage());
  if (p === '/link') return html(res, linkPage(url.searchParams.get('token') || ''));

  // Plaid OAuth on iPhone: big banks (Chase, Bank of America...) send people back here, a universal
  // link that opens Leftover. Apple reads which app may open it from this file (set APPLE_TEAM_ID).
  if (p === '/.well-known/apple-app-site-association' || p === '/apple-app-site-association') {
    const team = process.env.APPLE_TEAM_ID;
    if (!team) return send(res, 404, { error: 'not configured' });
    return send(res, 200, { applinks: { details: [{ appIDs: [`${team}.${APPLE_BUNDLE}`], components: [{ '/': '/plaid-oauth*', comment: 'Back from the bank during Plaid sign-in' }] }] } });
  }
  if (p === '/plaid-oauth') return html(res, '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leftover</title><body style="font-family:-apple-system,system-ui,sans-serif;padding:40px 24px;text-align:center"><h2>Back to Leftover</h2><p>If Leftover does not open by itself, open the app to finish connecting your bank.</p></body>');

  // The privacy policy and support pages, for the App Store listing and the app's Settings.
  const page = ({ '/privacy': 'privacy.html', '/privacy.html': 'privacy.html', '/support': 'support.html', '/support.html': 'support.html' } as Record<string, string>)[p.replace(/\/$/, '')];
  if (page) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    return void fs.createReadStream(path.join(ROOT, 'docs', page)).pipe(res);
  }
  serveFile(url, res);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    if (!(e instanceof HttpError)) console.error('[server]', e);
    if (!res.headersSent) send(res, e instanceof HttpError ? e.status : 500, { error: e instanceof HttpError ? e.message : 'server error' });
    else res.end();
  });
});

(async () => {
  if (pool) {
    await migrate();
    await ensureTables();
    await Admin.ensureSeenTable();
    await Blog.ensureBlogTables();
    await Subs.ensureSubscriberTable();
    await Teardowns.ensureStoryTable();
    await Bank.ensurePlaidTables();
    await Mfa.ensureMfaTables();
    await Insights.ensureInsightsTable();
  } else console.log('[db] no DATABASE_URL: accounts, sync and MCP are off');
  server.listen(PORT, () => console.log(`Leftover on :${PORT} (${BASE})`));
  scheduleTrends();
  Subs.scheduleCourse();
})().catch((e) => {
  console.error('[startup]', e);
  process.exit(1);
});
