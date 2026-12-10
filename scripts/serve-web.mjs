// Serves the web build in dist/ (run `npm run build:web` first). No dependencies.
// Used to host a browser version of the app for testing on a phone.
//
// Private preview gate (2026-12-10, owner: "gate it so people can't access it yet"):
// when GATE_KEY is set (Railway → web service → Variables), app pages need the key, either
// as ?key=<GATE_KEY> on the address (it is then remembered in a cookie for 30 days) or that
// cookie. Everyone else gets a "coming soon" page. Static files (scripts, images, fonts) are
// still served without the key: they don't run anything on their own, and Safari won't send
// the cookie inside an embedded page, so gating them would break the preview on the website.
// Unset GATE_KEY (or delete it) to open the app to everyone.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || 'dist');
const PORT = Number(process.env.PORT || 8080);
const GATE_KEY = process.env.GATE_KEY || '';
const GATE_COOKIE = 'nyoni_preview';
const GATE_TOKEN = GATE_KEY ? crypto.createHash('sha256').update('nyoni-preview:' + GATE_KEY).digest('hex') : '';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
  '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json', '.task': 'application/octet-stream',
};

const COMING_SOON = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Nyoni Couture · Coming soon</title>
<style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#0b0b0b;color:#efe9dd;font:16px/1.5 Georgia,serif;text-align:center;padding:24px;box-sizing:border-box}
h1{font-weight:400;font-size:28px;margin:0 0 8px;color:#c9a96a}p{margin:0 0 6px;color:#b9b2a5}a{color:#c9a96a}</style></head>
<body><main><h1>Nyoni Couture</h1><p>Our suit sizing and design app is coming soon.</p><p><a href="https://nyonicouture.com">Visit nyonicouture.com</a></p></main></body></html>`;

function sameText(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function hasGateCookie(req) {
  return (req.headers.cookie || '').split(/;\s*/).some((part) => {
    const eq = part.indexOf('=');
    return eq > 0 && part.slice(0, eq) === GATE_COOKIE && sameText(part.slice(eq + 1), GATE_TOKEN);
  });
}

http
  .createServer((req, res) => {
    const full = new URL(req.url || '/', 'http://localhost');
    const url = decodeURIComponent(full.pathname);
    if (url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{"ok":true}');
    }
    let file = path.join(ROOT, url);
    if (!file.startsWith(ROOT)) {
      res.writeHead(400);
      return res.end();
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
    const ext = path.extname(file);
    const headers = {
      'content-type': TYPES[ext] || 'application/octet-stream',
      'cache-control': url.startsWith('/_expo/') || url.startsWith('/assets/') || url.startsWith('/pose/vendor/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (GATE_KEY && ext === '.html') {
      headers['x-robots-tag'] = 'noindex, nofollow';
      headers['cache-control'] = 'no-store';
      const key = full.searchParams.get('key');
      if (key && sameText(key, GATE_KEY)) {
        headers['set-cookie'] = `${GATE_COOKIE}=${GATE_TOKEN}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=None`;
      } else if (!hasGateCookie(req)) {
        res.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
        return res.end(COMING_SOON);
      }
    }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`Serving ${ROOT} on :${PORT}${GATE_KEY ? ' (private preview: key required)' : ''}`));
