// Serves the web build and a small, cached crypto price API for the app.
// No dependencies: Node's own http and fetch. Run with `node server.js`.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const DIST = path.join(__dirname, 'dist');
const CG = 'https://api.coingecko.com/api/v3';
const KEY = process.env.COINGECKO_API_KEY; // optional demo or pro key

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.map': 'application/json',
};
const VS = new Set(['usd', 'eur', 'gbp', 'jpy', 'inr', 'sek', 'brl', 'aud', 'cad']);
const ID = /^[a-z0-9-]{1,80}$/;

// Prices are cached per coin and currency for a minute, so many users cost one upstream call.
const PRICE_TTL = 60 * 1000;
const SEARCH_TTL = 60 * 60 * 1000;
const priceCache = new Map(); // `${id}:${vs}` -> { price, change24h, at }
const searchCache = new Map(); // query -> { coins, at }

async function cg(pathAndQuery) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(CG + pathAndQuery, {
      signal: ctrl.signal,
      headers: { accept: 'application/json', ...(KEY ? { 'x-cg-demo-api-key': KEY } : {}) },
    });
    if (!res.ok) {
      const err = new Error('upstream ' + res.status);
      err.status = res.status === 429 ? 429 : 502;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function send(res, status, body, extra = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
    ...extra,
  });
  res.end(JSON.stringify(body));
}

async function prices(url, res) {
  const vs = (url.searchParams.get('vs') || 'usd').toLowerCase();
  const ids = [...new Set((url.searchParams.get('ids') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!VS.has(vs) || !ids.length || ids.length > 50 || !ids.every((i) => ID.test(i))) return send(res, 400, { error: 'bad request' });
  const now = Date.now();
  const need = ids.filter((id) => !(priceCache.get(`${id}:${vs}`)?.at > now - PRICE_TTL));
  if (need.length) {
    try {
      const data = await cg(`/simple/price?ids=${need.join(',')}&vs_currencies=${vs}&include_24hr_change=true`);
      for (const id of need) {
        const d = data[id];
        if (d && typeof d[vs] === 'number') priceCache.set(`${id}:${vs}`, { price: d[vs], change24h: d[`${vs}_24h_change`] ?? null, at: now });
      }
    } catch (e) {
      // Serve what is cached, even if old, rather than nothing.
      if (!ids.some((id) => priceCache.has(`${id}:${vs}`))) return send(res, e.status || 502, { error: 'prices unavailable' });
    }
  }
  const out = {};
  let at = now;
  for (const id of ids) {
    const c = priceCache.get(`${id}:${vs}`);
    if (c) {
      out[id] = { price: c.price, change24h: c.change24h };
      at = Math.min(at, c.at);
    }
  }
  send(res, 200, { prices: out, at, source: 'CoinGecko' });
}

async function search(url, res) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 40);
  if (q.length < 2) return send(res, 200, { coins: [] });
  const hit = searchCache.get(q);
  if (hit && hit.at > Date.now() - SEARCH_TTL) return send(res, 200, { coins: hit.coins });
  try {
    const data = await cg(`/search?query=${encodeURIComponent(q)}`);
    const coins = (data.coins || []).slice(0, 12).map((c) => ({ id: c.id, symbol: String(c.symbol || '').toUpperCase(), name: c.name, rank: c.market_cap_rank ?? null }));
    if (searchCache.size > 2000) searchCache.clear();
    searchCache.set(q, { coins, at: Date.now() });
    send(res, 200, { coins });
  } catch (e) {
    send(res, e.status || 502, { error: 'search unavailable' });
  }
}

// ---- Shared budgets ----
// Each household is a list of end-to-end encrypted events. The server cannot read them: it only
// stores them in order and hands back what a phone has not seen. Writes and reads need the token
// that both phones derive from the household key.
// Railway mounts a persistent volume at /data; locally the data folder sits next to this file.
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
const H_DIR = path.join(DATA_DIR, 'households');
fs.mkdirSync(H_DIR, { recursive: true });
const HID = /^[a-f0-9]{32}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const MAX_ITEM = 4096; // bytes of base64 per event
const MAX_EVENTS = 20000;
const households = new Map(); // id -> { token, items: [{ seq, data, at }] }

// A deleted household leaves a marker, so the other phone learns it is gone instead of starting over.
const deletedFile = (id) => path.join(H_DIR, `${id}.deleted`);
const isDeleted = (id) => fs.existsSync(deletedFile(id));

function loadHousehold(id) {
  if (households.has(id)) return households.get(id);
  const file = path.join(H_DIR, `${id}.json`);
  const h = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (h) households.set(id, h);
  return h;
}
function saveHousehold(id, h) {
  const file = path.join(H_DIR, `${id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(h));
  fs.renameSync(tmp, file); // atomic, so a crash never leaves half a file
  households.set(id, h);
}

// A little rate limiting per address, so one client cannot flood the store.
const hits = new Map();
function limited(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  const now = Date.now();
  const h = hits.get(ip) || { n: 0, reset: now + 60000 };
  if (now > h.reset) { h.n = 0; h.reset = now + 60000; }
  h.n++;
  hits.set(ip, h);
  if (hits.size > 50000) hits.clear();
  return h.n > 240;
}

function readBody(req, limit = 300000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

async function householdApi(req, res, url, id, rest) {
  if (!HID.test(id)) return send(res, 400, { error: 'bad id' });
  const token = String(req.headers['x-token'] || '');
  if (!TOKEN.test(token)) return send(res, 401, { error: 'no token' });
  if (limited(req)) return send(res, 429, { error: 'slow down' });
  if (isDeleted(id)) return send(res, 410, { error: 'deleted' });
  let h = loadHousehold(id);
  if (h && h.token !== token) return send(res, 403, { error: 'not allowed' });

  // Delete it for both phones: the encrypted events go, a marker stays.
  if (rest === '' && req.method === 'DELETE') {
    const file = path.join(H_DIR, `${id}.json`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    households.delete(id);
    fs.writeFileSync(deletedFile(id), JSON.stringify({ at: Date.now() }));
    return send(res, 200, { deleted: true });
  }

  if (rest === '/events' && req.method === 'POST') {
    let body;
    try { body = await readBody(req); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50 || !items.every((x) => typeof x === 'string' && x.length <= MAX_ITEM && /^[A-Za-z0-9+/=_-]+$/.test(x))) {
      return send(res, 400, { error: 'bad items' });
    }
    if (!h) h = { token, items: [], createdAt: Date.now() };
    if (h.items.length + items.length > MAX_EVENTS) return send(res, 507, { error: 'household is full' });
    let seq = h.items.length ? h.items[h.items.length - 1].seq : 0;
    for (const data of items) h.items.push({ seq: ++seq, data, at: Date.now() });
    saveHousehold(id, h);
    return send(res, 200, { seq });
  }
  if (rest === '/events' && req.method === 'GET') {
    if (!h) return send(res, 200, { items: [], seq: 0 });
    const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
    const items = h.items.filter((x) => x.seq > after).slice(0, 500).map(({ seq, data }) => ({ seq, data }));
    const seq = items.length ? items[items.length - 1].seq : after;
    return send(res, 200, { items, seq });
  }
  return send(res, 404, { error: 'not found' });
}

function serveFile(url, res) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.includes('\0')) return send(res, 400, { error: 'bad path' });
  const safe = path.normalize(rel).replace(/^([/\\])+/, '');
  let file = path.join(DIST, safe);
  if (!file.startsWith(DIST)) return send(res, 400, { error: 'bad path' });
  const candidates = [file, file + '.html', path.join(file, 'index.html')];
  file = candidates.find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) || path.join(DIST, 'index.html');
  const ext = path.extname(file);
  const immutable = file.includes(`${path.sep}_expo${path.sep}static${path.sep}`) || file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, {
    'content-type': TYPES[ext] || 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local');
  if (req.method === 'OPTIONS') return send(res, 204, {}, { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': '*' });
  const hm = url.pathname.match(/^\/api\/h\/([^/]+)(\/.*)?$/);
  if (hm) return void householdApi(req, res, url, hm[1], hm[2] ?? '').catch(() => send(res, 500, { error: 'server error' }));
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
  if (url.pathname === '/api/health') return send(res, 200, { ok: true });
  if (url.pathname === '/api/crypto/prices') return void prices(url, res);
  if (url.pathname === '/api/crypto/search') return void search(url, res);
  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not found' });
  // The privacy policy and support pages, for the App Store listing and the app's Settings.
  const page = { '/privacy': 'privacy.html', '/privacy.html': 'privacy.html', '/support': 'support.html', '/support.html': 'support.html' }[url.pathname.replace(/\/$/, '')];
  if (page) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    return void fs.createReadStream(path.join(__dirname, 'docs', page)).pipe(res);
  }
  serveFile(url, res);
});

server.listen(PORT, () => console.log(`Leftover on :${PORT}`));
