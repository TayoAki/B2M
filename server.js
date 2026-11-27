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
  if (req.method === 'OPTIONS') return send(res, 204, {}, { 'access-control-allow-methods': 'GET', 'access-control-allow-headers': '*' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
  if (url.pathname === '/api/health') return send(res, 200, { ok: true });
  if (url.pathname === '/api/crypto/prices') return void prices(url, res);
  if (url.pathname === '/api/crypto/search') return void search(url, res);
  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not found' });
  serveFile(url, res);
});

server.listen(PORT, () => console.log(`Leftover on :${PORT}`));
