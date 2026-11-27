// Nyoni Couture measurement and suit-photo API. No dependencies: `node server/index.mjs`.
import http from 'node:http';
import { scan, scanConfigured } from './scan.mjs';
import { geometryCheck } from './geometry.mjs';
import { cleanRecord, exportTokenOk, readRecords, saveRecord, tailorCodeOk } from './calibration.mjs';
import { render } from './render.mjs';
import { checkPhoto } from './check.mjs';

const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 6 * 1024 * 1024;
// Requests per hour per client, per endpoint. A scan makes one measure call and a
// few photo checks; the suit builder makes a photo for each design change.
const LIMITS = {
  '/v1/measure': Number(process.env.RATE_LIMIT_PER_HOUR || 12),
  '/v1/check': Number(process.env.CHECK_LIMIT_PER_HOUR || 120),
  '/v1/render': Number(process.env.RENDER_LIMIT_PER_HOUR || 60),
  '/v1/calibration': 240,
};

const hits = new Map();
function allowed(ip, route, boost = 1) {
  const key = `${route} ${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 3_600_000);
  if (recent.length >= LIMITS[route] * boost) return false;
  recent.push(now);
  hits.set(key, recent);
  return true;
}

// Drop idle entries so the map does not grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (!v.some((t) => now - t < 3_600_000)) hits.delete(k);
}, 600_000).unref();

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-tailor-code',
    'access-control-allow-methods': 'POST, OPTIONS',
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('too_large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const isB64Jpeg = (s) => typeof s === 'string' && s.length > 1000 && s.startsWith('/9j/');

export const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  // `scan` tells the app up front whether a photo scan can work, before anyone poses.
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, scan: scanConfigured() });
  if (req.method === 'GET' && req.url === '/v1/calibration/export') {
    if (!exportTokenOk(req.headers.authorization || '')) return send(res, 401, { ok: false, reason: 'unauthorized' });
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
    return res.end(readRecords());
  }
  if (req.method !== 'POST' || !(req.url in LIMITS)) {
    return send(res, 404, { ok: false, reason: 'not_found' });
  }

  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  // Everyone on a shop's Wi-Fi shares one address, so a phone with the tailor code gets 10x
  // the limit; a fitting day of 20 scans would otherwise be blocked after 12.
  const boost = tailorCodeOk(req.headers['x-tailor-code'] || '') ? 10 : 1;
  if (!allowed(ip, req.url, boost)) return send(res, 429, { ok: false, reason: 'rate_limited' });

  let input;
  try {
    input = JSON.parse(await readBody(req));
  } catch (e) {
    return send(res, e.message === 'too_large' ? 413 : 400, { ok: false, reason: 'bad_request' });
  }
  if (req.url === '/v1/calibration') {
    if (!tailorCodeOk(req.headers['x-tailor-code'] || '')) return send(res, 401, { ok: false, reason: 'wrong_code' });
    let record;
    try {
      record = cleanRecord(input);
    } catch {
      return send(res, 400, { ok: false, reason: 'bad_request' });
    }
    try {
      saveRecord(record);
    } catch (e) {
      console.error('calibration save failed', e?.code);
      return send(res, 500, { ok: false, reason: 'not_saved' });
    }
    console.log(new Date().toISOString(), 'calibration saved');
    return send(res, 200, { ok: true, id: record.id });
  }

  if (req.url === '/v1/check') {
    if (!isB64Jpeg(input.image)) return send(res, 400, { ok: false, reason: 'bad_request' });
    try {
      // The geometry check is free and takes ~0.1 s, so it runs first; the AI check
      // then catches what geometry cannot see (lighting, loose clothes).
      const geo = await geometryCheck({ image: input.image, pose: input.pose });
      if (geo.ok && geo.pass === false) {
        console.log(new Date().toISOString(), 'check', `geometry:${geo.issue}`);
        return send(res, 200, { ok: true, pass: false, issue: geo.issue });
      }
      const result = await checkPhoto({ image: input.image, pose: input.pose });
      console.log(new Date().toISOString(), 'check', result.ok ? (result.verdict.ok ? 'pass' : result.verdict.issue) : result.reason);
      if (result.ok) return send(res, 200, { ok: true, pass: result.verdict.ok, issue: result.verdict.issue });
      return send(res, result.reason === 'bad_request' ? 400 : 502, { ok: false, reason: result.reason });
    } catch (e) {
      console.error('check failed', e?.name);
      return send(res, 502, { ok: false, reason: 'upstream' });
    }
  }

  if (req.url === '/v1/render') {
    try {
      const result = await render(input.design);
      console.log(new Date().toISOString(), 'render', result.ok ? 'ok' : result.reason);
      if (result.ok) return send(res, 200, result);
      return send(res, result.reason === 'bad_request' ? 400 : 502, { ok: false, reason: result.reason });
    } catch (e) {
      console.error('render failed', e?.name);
      return send(res, 502, { ok: false, reason: 'upstream' });
    }
  }

  const heightCm = Number(input.heightCm);
  const weightKg = Number(input.weightKg);
  if (
    !isB64Jpeg(input.front) || !isB64Jpeg(input.side) ||
    !(heightCm >= 120 && heightCm <= 230) || !(weightKg >= 35 && weightKg <= 250)
  ) {
    return send(res, 400, { ok: false, reason: 'bad_request' });
  }

  try {
    const result = await scan({ front: input.front, side: input.side, heightCm, weightKg });
    // Log the outcome only. Photos and measurements are never logged or stored.
    console.log(new Date().toISOString(), 'measure', result.ok ? `ok ${result.method} geometry=${result.raw.geometry ? 'yes' : 'no'}` : `${result.reason} ${result.issue ?? ''}`);
    if (result.ok) return send(res, 200, result);
    if (result.reason === 'unusable_photos') return send(res, 422, result);
    return send(res, 502, { ok: false, reason: result.reason });
  } catch (e) {
    console.error('measure failed', e?.name);
    return send(res, 502, { ok: false, reason: 'upstream' });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, () => console.log(`Nyoni Couture API on :${PORT}`));
}
