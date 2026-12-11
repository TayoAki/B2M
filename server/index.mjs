// Nyoni Couture app API. No dependencies: `node server/index.mjs`.
//
//   GET  /health                   is the service up, and can scans and the shop work
//   POST /v1/check                 framing check on one scan photo
//   POST /v1/measure               measurements from a front and a side photo
//   POST /v1/render                AI photo of a suit design
//   POST /v1/calibration           tailor check (tailor code)        GET /v1/calibration/export (token)
//   GET  /v1/shop/catalog          what's for sale, with stock per store
//   POST /v1/shop/checkout         Square checkout link for one item or a bag
//   GET  /v1/shop/orders           orders placed from this phone     GET /v1/shop/thanks (after paying)
//   POST /v1/devices               register a phone for notifications DELETE /v1/devices
//   POST /v1/square/events         Square events forwarded by the WordPress plugin (signed)
//   POST /v1/push/broadcast        send an announcement to phones that opted in (token)
//   POST /v1/auth/email/start      email a sign-in code              POST /v1/auth/email/verify
//   POST /v1/auth/apple            Sign in with Apple                POST /v1/auth/sign-out
//   GET  /v1/account               the signed-in account and its backup
//   POST /v1/account/profile       save the backup (measurements, designs) DELETE /v1/account
//   GET  /v1/bookings/options      fitting services and stores       POST /v1/bookings/availability
//   POST /v1/bookings              book a fitting in Square          GET /v1/bookings, POST /v1/bookings/cancel
//   GET  /v1/inbox                 notifications sent to this phone
//   GET  /v1/catalog/fabrics       custom-suit fabrics with photos   GET /v1/catalog/image
//   GET  /v1/catalog/look          a fabric in one jacket look (made once if missing)
import crypto from 'node:crypto';
import http from 'node:http';
import { scan, scanConfigured } from './scan.mjs';
import { geometryCheck } from './geometry.mjs';
import { cleanRecord, exportTokenOk, readRecords, saveRecord, tailorCodeOk } from './calibration.mjs';
import { render } from './render.mjs';
import { checkPhoto } from './check.mjs';
import * as square from './square.mjs';
import * as db from './state.mjs';
import fs from 'node:fs';
import { checkBackInStock, remindFittings, expireDeposits, whenText, handleSquareEvent, handleWooEvent, notify, ordersForInstall } from './notify.mjs';
import * as segments from './segments.mjs';
import { isExpoToken } from './push.mjs';
import * as auth from './auth.mjs';
import * as sheets from './designs.mjs';
import * as factory from './factory.mjs';
import * as catalog from './catalog.mjs';
import * as looks from './looks.mjs';
import { buildOrder } from './factory-order.mjs';
import { quote as chargeQuote } from './charges.mjs';

// Custom suit price and the tax/shipping rules (the app reads the same files).
const readCatalogJson = (f) => JSON.parse(fs.readFileSync(new URL(`./catalog/${f}`, import.meta.url), 'utf8'));
const PRICING = readCatalogJson('pricing.json');
const CHARGES = readCatalogJson('charges.json');
/** Pickup at a store or shipping to a US state, from what the app sent; null if unusable. */
function cleanFulfilment(f) {
  if (f?.type === 'pickup' && typeof f.store === 'string') return { type: 'pickup', store: f.store.slice(0, 60) };
  if (f?.type === 'ship' && typeof f.state === 'string') return { type: 'ship', state: f.state.toUpperCase().slice(0, 2), zip: String(f.zip || '').slice(0, 10) };
  return null;
}

const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 6 * 1024 * 1024;
const PUBLIC_URL = () =>
  (process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${PORT}`)).replace(/\/$/, '');

// Requests per hour per client, per route. A scan makes one measure call and a few photo
// checks; the suit builder makes a photo for each design change.
const LIMITS = {
  'POST /v1/measure': Number(process.env.RATE_LIMIT_PER_HOUR || 12),
  'POST /v1/check': Number(process.env.CHECK_LIMIT_PER_HOUR || 120),
  'POST /v1/render': Number(process.env.RENDER_LIMIT_PER_HOUR || 60),
  'POST /v1/calibration': 240,
  'GET /v1/shop/catalog': 600,
  'POST /v1/shop/checkout': 30,
  'GET /v1/shop/orders': 240,
  'POST /v1/devices': 60,
  'DELETE /v1/devices': 60,
  'POST /v1/auth/email/start': 20,
  'POST /v1/auth/email/verify': 40,
  'POST /v1/auth/apple': 40,
  'POST /v1/account/profile': 240,
  'DELETE /v1/account': 20,
  'POST /v1/push/opened': 240,
  'POST /v1/shop/watch': 120,
  'GET /v1/shop/watches': 240,
  'GET /v1/bookings/options': 600,
  'POST /v1/bookings/availability': 240,
  'POST /v1/bookings': 20,
  'GET /v1/bookings': 240,
  'POST /v1/bookings/cancel': 20,
  'GET /v1/inbox': 240,
  'GET /v1/designs/sheet': 600,
  'GET /v1/catalog/fabrics': 600,
  'GET /v1/catalog/image': 3000,
  'GET /v1/catalog/look': 600,
  'GET /v1/catalog/remote': 6000,
  'GET /v1/designs/photo': 600,
};

const hits = new Map();
function allowed(ip, route, boost = 1) {
  if (!(route in LIMITS)) return true;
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

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization, x-tailor-code, x-install-id',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
};

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS });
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
const isInstallId = (s) => typeof s === 'string' && /^[A-Za-z0-9-]{20,64}$/.test(s);
const log = (...a) => console.log(new Date().toISOString(), ...a);

function equalSecret(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const adminOk = (req) => {
  const admin = process.env.PUSH_ADMIN_TOKEN;
  return !!admin && equalSecret(req.headers.authorization || '', `Bearer ${admin}`);
};
const ADMIN_HTML = (() => {
  try {
    return fs.readFileSync(new URL('./admin.html', import.meta.url), 'utf8');
  } catch {
    return '<p>Staff page missing.</p>';
  }
})();

/** Sends a staff announcement to a segment and records it as a campaign. */
async function sendCampaign({ title, body, url, filter, segmentName }) {
  const audience = segments.audience(filter);
  const campaign = db.saveCampaign({
    id: crypto.randomUUID(),
    title,
    body,
    url: url || null,
    filter: segments.cleanFilter(filter),
    segmentName: segmentName || null,
    sentAt: new Date().toISOString(),
    audience: audience.length,
  });
  const data = { campaignId: campaign.id, ...(url ? { url } : {}) };
  const result = await notify(audience, 'offers', { title, body, data });
  db.saveCampaign({ id: campaign.id, sent: result.sent, failed: result.failed });
  log('campaign', `sent=${result.sent} failed=${result.failed}`);
  return { campaignId: campaign.id, sent: result.sent, failed: result.failed };
}

// New look photos cost money to make, so the server makes at most this many an hour.
let lookWindow = { start: 0, count: 0 };
function lookBudget() {
  if (Date.now() - lookWindow.start > 3600e3) lookWindow = { start: Date.now(), count: 0 };
  if (lookWindow.count >= Number(process.env.LOOKS_PER_HOUR || 120)) return false;
  lookWindow.count++;
  return true;
}

const factoryOrdersOn = () => process.env.FACTORY_ORDERS === 'on' && factory.factoryConfigured();

const DEPOSIT_MINUTES = Number(process.env.DEPOSIT_MINUTES || 60);
const formatUsd = (cents) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function bookingView(x, id, loc, allowCancel) {
  const cancelled = /CANCELLED|DECLINED|NO_SHOW/.test(x.status || '');
  return {
    id,
    startAt: x.startAt,
    minutes: x.minutes,
    serviceName: x.serviceName,
    staffName: x.staffName,
    store: loc ? { id: loc.id, name: loc.name, address: loc.address, timezone: loc.timezone } : null,
    status: cancelled ? 'cancelled' : x.status === 'PENDING' ? 'pending' : 'confirmed',
    canCancel: !!allowCancel && !cancelled && Date.parse(x.startAt) > Date.now(),
    designTitle: x.designTitle || null,
    deposit: x.deposit
      ? {
          amount: x.deposit.amount,
          paid: !!x.deposit.paid,
          refunded: !!x.deposit.refunded,
          full: !!x.deposit.full,
          keep: x.deposit.full ? x.deposit.keep ?? null : null,
          refundedAmount: x.deposit.refundedAmount ?? null,
          payUrl: !x.deposit.paid && !cancelled ? x.deposit.url : null,
          dueBy: x.deposit.dueBy,
          refundable: Date.parse(x.startAt) - Date.now() >= 24 * 3600e3,
        }
      : null,
  };
}

function cleanMessage(input) {
  const title = String(input.title || '').trim().slice(0, 60);
  const body = String(input.body || '').trim().slice(0, 180);
  const url = typeof input.url === 'string' && /^\/[A-Za-z0-9/_\-[\]()]*$/.test(input.url) ? input.url : null;
  return title && body ? { title, body, url } : null;
}

/** The WordPress plugin signs what it forwards: base64(HMAC-SHA256(BRIDGE_SECRET, body)). */
export function bridgeSignatureOk(raw, signature, secret = process.env.BRIDGE_SECRET) {
  if (!secret || !signature) return false;
  const want = crypto.createHmac('sha256', secret).update(raw).digest('base64');
  return equalSecret(signature, want);
}

const routes = {
  'GET /health': async () => [200, { ok: true, scan: scanConfigured(), shop: square.squareConfigured(), accounts: auth.accountsConfigured(), factory: factory.factoryConfigured() }],

  'GET /v1/calibration/export': async (req, res) => {
    if (!exportTokenOk(req.headers.authorization || '')) return [401, { ok: false, reason: 'unauthorized' }];
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
    res.end(readRecords());
    return null;
  },

  'POST /v1/calibration': async (req, input) => {
    if (!tailorCodeOk(req.headers['x-tailor-code'] || '')) return [401, { ok: false, reason: 'wrong_code' }];
    let record;
    try {
      record = cleanRecord(input);
    } catch {
      return [400, { ok: false, reason: 'bad_request' }];
    }
    try {
      saveRecord(record);
    } catch (e) {
      console.error('calibration save failed', e?.code);
      return [500, { ok: false, reason: 'not_saved' }];
    }
    log('calibration saved');
    return [200, { ok: true, id: record.id }];
  },

  'POST /v1/check': async (req, input) => {
    if (!isB64Jpeg(input.image)) return [400, { ok: false, reason: 'bad_request' }];
    // The geometry check is free and takes ~0.1 s, so it runs first; the AI check
    // then catches what geometry cannot see (lighting, loose clothes).
    const geo = await geometryCheck({ image: input.image, pose: input.pose });
    if (geo.ok && geo.pass === false) {
      log('check', `geometry:${geo.issue}`);
      return [200, { ok: true, pass: false, issue: geo.issue }];
    }
    const result = await checkPhoto({ image: input.image, pose: input.pose });
    log('check', result.ok ? (result.verdict.ok ? 'pass' : result.verdict.issue) : result.reason);
    if (result.ok) return [200, { ok: true, pass: result.verdict.ok, issue: result.verdict.issue }];
    return [result.reason === 'bad_request' ? 400 : 502, { ok: false, reason: result.reason }];
  },

  'POST /v1/render': async (req, input) => {
    const result = await render(input.design);
    log('render', result.ok ? 'ok' : result.reason);
    if (result.ok) return [200, result];
    return [result.reason === 'bad_request' ? 400 : 502, { ok: false, reason: result.reason }];
  },

  'POST /v1/measure': async (req, input) => {
    const heightCm = Number(input.heightCm);
    const weightKg = Number(input.weightKg);
    if (!isB64Jpeg(input.front) || !isB64Jpeg(input.side) || !(heightCm >= 120 && heightCm <= 230) || !(weightKg >= 35 && weightKg <= 250)) {
      return [400, { ok: false, reason: 'bad_request' }];
    }
    const result = await scan({ front: input.front, side: input.side, heightCm, weightKg });
    // Log the outcome only. Photos and measurements are never logged or stored.
    log('measure', result.ok ? `ok ${result.method} geometry=${result.raw.geometry ? 'yes' : 'no'}` : `${result.reason} ${result.issue ?? ''}`);
    if (result.ok) return [200, result];
    if (result.reason === 'unusable_photos') return [422, result];
    return [502, { ok: false, reason: result.reason }];
  },

  'GET /v1/shop/catalog': async () => {
    if (!square.squareConfigured()) return [503, { ok: false, reason: 'shop_off' }];
    return [200, { ok: true, ...(await square.shop()) }];
  },

  'POST /v1/shop/checkout': async (req, input) => {
    if (!square.squareConfigured()) return [503, { ok: false, reason: 'shop_off' }];
    const { installId, locationId } = input;
    const delivery = input.delivery === true;
    // One item (variationId) or a bag of up to 10 lines, each 1 to 3 of a size.
    const raw = Array.isArray(input.lines) ? input.lines : [{ variationId: input.variationId, quantity: input.quantity }];
    const lines = [];
    for (const l of raw.slice(0, 10)) {
      if (typeof l?.variationId !== 'string') continue;
      const quantity = Math.max(1, Math.min(3, Math.floor(Number(l.quantity) || 1)));
      const same = lines.find((x) => x.variationId === l.variationId);
      if (same) same.quantity = Math.min(3, same.quantity + quantity);
      else lines.push({ variationId: l.variationId, quantity });
    }
    if (!isInstallId(installId) || !lines.length) return [400, { ok: false, reason: 'bad_request' }];
    const shop = await square.shop();
    for (const l of lines) {
      l.item = shop.items.find((i) => i.variations.some((v) => v.id === l.variationId));
      l.v = l.item?.variations.find((x) => x.id === l.variationId);
      if (!l.v) return [404, { ok: false, reason: 'not_found', variationIds: [l.variationId] }];
    }
    const has = (l, locId) => l.item.soldAt.includes(locId) && (!l.v.tracked || (l.v.stock[locId] || 0) >= l.quantity);
    const short = (locId) => lines.filter((l) => !has(l, locId)).map((l) => l.variationId);
    let loc;
    let shipFrom = '';
    if (delivery) {
      // Every piece must be in stock somewhere. The order goes to the store that has the most of
      // the bag; the note tells staff where any other piece is, so they can send it on.
      const missing = lines.filter((l) => l.v.tracked && Object.values(l.v.stock).reduce((a, b) => a + b, 0) < l.quantity).map((l) => l.variationId);
      if (missing.length) return [409, { ok: false, reason: 'out_of_stock', variationIds: missing }];
      const covered = (id) => lines.filter((l) => has(l, id)).length;
      const score = (id) => lines.reduce((a, l) => a + (l.v.stock[id] || 0), 0);
      loc = [...shop.locations].sort((a, b) => covered(b.id) - covered(a.id) || score(b.id) - score(a.id))[0];
      if (!loc) return [400, { ok: false, reason: 'bad_store' }];
      const elsewhere = lines.filter((l) => !has(l, loc.id)).map((l) => {
        const best = Object.entries(l.v.stock).sort((a, b) => b[1] - a[1])[0]?.[0];
        return `${l.item.name} (${l.v.name}) is at ${shop.locations.find((x) => x.id === best)?.name || 'another store'}`;
      });
      if (elsewhere.length) shipFrom = ` Not all at ${loc.name}: ${elsewhere.join('; ')}.`;
    } else {
      loc = shop.locations.find((x) => x.id === locationId);
      if (!loc || lines.some((l) => !l.item.soldAt.includes(loc.id))) return [400, { ok: false, reason: 'bad_store' }];
      const missing = short(loc.id);
      if (missing.length) return [409, { ok: false, reason: 'out_of_stock', variationIds: missing }];
    }

    if (!db.getDevice(installId)) db.upsertDevice(installId, { token: null, prefs: { reminders: false, orders: false, offers: false } });
    const account = auth.accountFromRequest(req);
    const what = lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.item.name} (${l.v.name})`).join('; ');
    const note = `Ordered in the Nyoni Couture app. ${delivery ? `Ship to the customer (${String(input.shipTo?.state || '').toUpperCase()}).` : `Pickup at ${loc.name}.`} ${what}.${shipFrom}`;
    const subtotal = lines.reduce((a, l) => a + l.v.price * l.quantity, 0);
    const charges = chargeQuote(CHARGES, subtotal, delivery ? { type: 'ship', state: String(input.shipTo?.state || ''), zip: String(input.shipTo?.zip || '') } : { type: 'pickup', store: loc.name });
    if (charges.problem) return [400, { ok: false, reason: 'need_state', message: charges.problem }];
    const link = await square.createCheckout({
      taxPercent: charges.taxRate,
      taxName: charges.taxLabel,
      shipping: charges.shipping,
      taxShipping: CHARGES.tax.taxShipping,
      lines: lines.map((l) => ({ variationId: l.variationId, quantity: l.quantity })),
      locationId: loc.id,
      delivery,
      redirectUrl: `${PUBLIC_URL()}/v1/shop/thanks`,
      note,
      idempotencyKey: crypto.randomUUID(),
      buyerEmail: account?.email,
    });
    const first = lines[0];
    const count = lines.reduce((a, l) => a + l.quantity, 0);
    db.addOrder(link.orderId, {
      installId,
      variationId: first.variationId,
      itemName: lines.length > 1 ? `${first.item.name} and ${count - first.quantity} more` : first.item.name,
      variationName: lines.length > 1 ? `${count} items` : first.v.name,
      price: subtotal,
      shipping: charges.shipping,
      tax: charges.tax,
      total: charges.total,
      image: first.item.images[0] || null,
      locationId: loc.id,
      locationName: loc.name,
      delivery,
      checkoutUrl: link.url,
      accountId: account?.id ?? null,
      category: first.item.category,
      categories: [...new Set(lines.map((l) => l.item.category))],
      lines: lines.map((l) => ({ variationId: l.variationId, quantity: l.quantity, itemName: l.item.name, variationName: l.v.name, price: l.v.price })),
    });
    log('checkout', delivery ? 'delivery' : 'pickup', `${lines.length} line(s)`);
    return [200, { ok: true, url: link.url, orderId: link.orderId }];
  },

  'GET /v1/shop/orders': async (req) => {
    const installId = req.headers['x-install-id'];
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    return [200, { ok: true, orders: await ordersForInstall(installId, auth.accountFromRequest(req)?.id) }];
  },

  // ---- Fittings (Square Appointments) ----
  'GET /v1/bookings/options': async () => {
    if (!square.squareConfigured()) return [503, { ok: false, reason: 'shop_off' }];
    const [b, locs] = await Promise.all([square.bookingSetup(), square.locations()]);
    if (!b.enabled || !b.services.length) return [200, { ok: true, enabled: false, services: [], stores: [] }];
    const stores = locs.filter((l) => b.locations.includes(l.id)).map((l) => ({ ...l, bookingSite: b.bookingSites?.[l.id] || null }));
    const services = b.services
      .filter((x) => x.teamMembers > 0)
      .map(({ id, name, description, minutes, price, locations }) => ({ id, name, description, minutes, price, deposit: /deposit/i.test(description), stores: locations ? stores.filter((l) => locations.includes(l.id)).map((l) => l.id) : stores.map((l) => l.id) }));
    return [200, { ok: true, enabled: true, services, stores, allowCancel: !!b.allowCancel, cancellationPolicy: b.settings?.cancellation_policy_text || null }];
  },

  'POST /v1/bookings/availability': async (req, input) => {
    if (!square.squareConfigured()) return [503, { ok: false, reason: 'shop_off' }];
    const { serviceId, locationId } = input;
    if (typeof serviceId !== 'string' || typeof locationId !== 'string') return [400, { ok: false, reason: 'bad_request' }];
    const b = await square.bookingSetup();
    if (!b.services.some((x) => x.id === serviceId) || !b.locations.includes(locationId)) return [404, { ok: false, reason: 'not_found' }];
    // Square answers a long search with a thin sample of times, so ask for two days at a time.
    const earliest = Date.now() + 30 * 60e3;
    const [all, locs] = await Promise.all([square.openTimes({ serviceId, locationId, days: 14 }), square.locations()]);
    const found = all.filter((a) => Date.parse(a.startAt) >= earliest);
    const loc = locs.find((l) => l.id === locationId);
    const seen = new Set();
    const slots = [];
    for (const a of found) {
      if (seen.has(a.startAt)) continue;
      if (!square.withinHours(loc, a.startAt, a.segments[0]?.duration_minutes)) continue;
      seen.add(a.startAt);
      const seg = a.segments[0] || {};
      slots.push({ startAt: a.startAt, teamMemberId: seg.team_member_id || null, staffName: b.team?.[seg.team_member_id] || null });
    }
    return [200, { ok: true, slots: slots.slice(0, 400) }];
  },

  'POST /v1/bookings': async (req, input) => {
    if (!square.squareConfigured()) return [503, { ok: false, reason: 'shop_off' }];
    const { installId, serviceId, locationId, startAt, teamMemberId } = input;
    const account = auth.accountFromRequest(req);
    const email = String(account?.email || input.email || '').trim().toLowerCase();
    const givenName = String(input.givenName || '').trim().slice(0, 60);
    const familyName = String(input.familyName || '').trim().slice(0, 60);
    let phone = String(input.phone || '').replace(/[^\d+]/g, '').slice(0, 16);
    if (/^\d{10}$/.test(phone)) phone = `+1${phone}`; // US number without the country code
    else if (/^1\d{10}$/.test(phone)) phone = `+${phone}`;
    const note = String(input.note || '').trim().slice(0, 400);
    if (!isInstallId(installId) || typeof serviceId !== 'string' || typeof locationId !== 'string' || !Date.parse(startAt)) return [400, { ok: false, reason: 'bad_request' }];
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !givenName) return [400, { ok: false, reason: 'need_contact' }];
    const b = await square.bookingSetup();
    const service = b.services.find((x) => x.id === serviceId);
    if (!service || !b.locations.includes(locationId)) return [404, { ok: false, reason: 'not_found' }];
    // Services that say they take a deposit (a no-show deposit at Nyoni) are paid for in the app.
    const deposit = /deposit/i.test(service.description) ? service.price || Number(process.env.DEFAULT_DEPOSIT_CENTS || 15000) : 0;
    const design = input.design ? sheets.cleanSheet(input.design) : null;
    if (input.design && !design) return [400, { ok: false, reason: 'bad_design' }];
    // Square checks the time is still free when the booking is made.
    const t = Date.parse(startAt);
    const locs = await square.locations();
    const loc = locs.find((l) => l.id === locationId);
    if (t < Date.now() || t > Date.now() + 31 * 864e5 || !square.withinHours(loc, startAt, service.minutes)) return [409, { ok: false, reason: 'slot_taken' }];
    if (typeof teamMemberId !== 'string' || !b.team?.[teamMemberId]) return [400, { ok: false, reason: 'bad_request' }];
    const slot = {
      startAt: new Date(t).toISOString(),
      segments: [{ duration_minutes: service.minutes, service_variation_id: service.id, service_variation_version: service.version, team_member_id: teamMemberId }],
    };
    let customerId, booking;
    let sheetToken = null;
    // The custom suit's total, worked out here from the flat price and the customer's
    // pickup-or-shipping choice (never taken from the app).
    const fulfilment = design ? cleanFulfilment(input.fulfilment) : null;
    const suitQuote = design && fulfilment ? chargeQuote(CHARGES, PRICING.flat, fulfilment) : null;
    const priced = suitQuote && !suitQuote.problem ? suitQuote : null;
    // The customer chose to pay for the whole suit now instead of the deposit (owner, 2026-12-10:
    // "both pay in full and deposit"). Only for a custom suit the server could price.
    const payFull = input.payment === 'full';
    if (payFull && !priced) return [400, { ok: false, reason: 'cannot_pay_full' }];
    const keepCents = deposit || Number(process.env.DEFAULT_DEPOSIT_CENTS || 15000);
    const charge = payFull ? priced.total : deposit;
    const priceText = priced
      ? `Suit ${formatUsd(priced.subtotal)}, ${priced.shippingLabel}${priced.shipping ? ` ${formatUsd(priced.shipping)}` : ' (free)'}, ${priced.taxLabel} ${formatUsd(priced.tax)}, total ${formatUsd(priced.total)}${fulfilment.type === 'ship' && fulfilment.zip ? ` (ZIP ${fulfilment.zip})` : ''}.`
      : '';
    if (design) {
      sheetToken = sheets.saveSheet(design, input.design.photo, {
        price: priced ? { ...priced, fulfilment } : null,
        customer: [givenName, familyName].filter(Boolean).join(' '),
        when: whenText(slot.startAt, loc?.timezone),
        store: loc?.name,
        source: String(input.design.source || '').slice(0, 40) || null,
      });
    }
    const sheetUrl = sheetToken ? `${PUBLIC_URL()}/v1/designs/sheet?t=${sheetToken}` : null;
    try {
      customerId = await square.findOrCreateCustomer({ email, givenName, familyName, phone });
      booking = await square.createBooking({
        startAt: slot.startAt,
        locationId,
        customerId,
        note: [
          'Booked in the Nyoni Couture app.',
          design ? `Design: ${design.title}. Sheet with photo, choices and sizes: ${sheetUrl}` : '',
          priceText,
          payFull
            ? `PAID IN FULL in the app: ${formatUsd(priced.total)} (Square order in My orders); if unpaid after an hour the app releases this time.`
            : deposit ? `Deposit ${formatUsd(deposit)} paid in the app (Square order in My orders); if unpaid after an hour the app releases this time.` : '',
          note,
        ].filter(Boolean).join(' '),
        segments: slot.segments,
        idempotencyKey: crypto.randomUUID(),
      });
    } catch (e) {
      if (sheetToken) sheets.removeSheet(sheetToken);
      log('booking failed', e.message);
      // Without Appointments Plus, Square may refuse bookings made through the API: send them to the booking page.
      const site = b.bookingSites?.[locationId] || null;
      if (e.status === 403 || e.status === 401) return [503, { ok: false, reason: 'book_online', bookingSite: site }];
      if (e.status === 409 || e.status === 400) return [409, { ok: false, reason: 'slot_taken' }];
      return [502, { ok: false, reason: 'failed', bookingSite: site }];
    }
    if (!db.getDevice(installId)) db.upsertDevice(installId, { token: null, prefs: { reminders: false, orders: false, offers: false } });
    db.linkCustomer(installId, customerId);
    const seg = slot.segments[0] || {};
    let depositInfo = null;
    if (charge) {
      try {
        const link = await square.createDepositLink({
          locationId,
          amount: charge,
          name: payFull ? `Custom suit, paid in full: ${design.title}` : `Deposit: ${service.name}${design ? ` (${design.title})` : ''}`,
          note: payFull
            ? `Custom suit paid in full in the app. ${priceText} With a ${service.name} appointment, ${whenText(slot.startAt, loc?.timezone)} at ${loc?.name}. Booking ${booking.id}.`
            : `No-show deposit for a ${service.name} appointment, ${whenText(slot.startAt, loc?.timezone)} at ${loc?.name}. Booking ${booking.id}.`,
          redirectUrl: `${PUBLIC_URL()}/v1/shop/thanks`,
          buyerEmail: email,
          idempotencyKey: crypto.randomUUID(),
        });
        // A full payment uses the deposit's hold, confirm and refund rules; within 24 hours only the
        // deposit amount (keep) is kept and the rest is refunded.
        depositInfo = { amount: charge, orderId: link.orderId, url: link.url, dueBy: new Date(Date.now() + DEPOSIT_MINUTES * 60e3).toISOString(), paid: false, ...(payFull ? { full: true, keep: Math.min(keepCents, charge) } : {}) };
        db.addOrder(link.orderId, {
          installId,
          kind: 'deposit', // payment events for both are matched to the booking this way
          bookingId: booking.id,
          itemName: payFull ? `Custom suit: ${design.title}` : `Deposit: ${service.name}`,
          variationName: whenText(slot.startAt, loc?.timezone),
          price: charge,
          image: null,
          locationId,
          locationName: loc?.name,
          delivery: false,
          checkoutUrl: link.url,
          accountId: account?.id ?? null,
          category: payFull ? 'Custom suit' : 'Deposit',
        });
      } catch (e) {
        // No way to take the deposit: don't hold a time nobody paid for.
        log(payFull ? 'full payment link failed' : 'deposit link failed', e.message);
        await square.cancelBooking(booking.id, booking.version).catch(() => {});
        if (sheetToken) sheets.removeSheet(sheetToken);
        return [502, { ok: false, reason: 'failed' }];
      }
    }
    db.saveBooking(booking.id, {
      installId,
      accountId: account?.id ?? null,
      customerId,
      startAt: booking.start_at,
      locationId,
      serviceName: service.name,
      minutes: seg.duration_minutes || service.minutes,
      staffName: b.team?.[seg.team_member_id] || null,
      status: booking.status,
      version: booking.version,
      source: design ? 'bespoke' : 'app',
      deposit: depositInfo,
      designTitle: design?.title || null,
      sheetToken,
      fulfilment,
      price: priced,
      // What the factory order is built from, once a tailor has checked it (see /admin).
      factoryInput: design && input.factory && JSON.stringify(input.factory).length < 20000
        ? { design: input.factory.design, profile: input.factory.profile, customer: [givenName, familyName].filter(Boolean).join(' ') }
        : null,
    });
    log('booking', service.name, payFull ? 'paid in full' : deposit ? 'deposit' : '', design ? 'design' : '');
    return [200, { ok: true, booking: bookingView(db.getBooking(booking.id), booking.id, loc, b.allowCancel), checkoutUrl: depositInfo?.url || null }];
  },

  'GET /v1/bookings': async (req) => {
    const installId = req.headers['x-install-id'];
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    const mine = db.bookingsFor(installId, auth.accountFromRequest(req)?.id);
    const [locs, b] = square.squareConfigured() ? await Promise.all([square.locations().catch(() => []), square.bookingSetup().catch(() => ({}))]) : [[], {}];
    // Refresh upcoming ones, in case staff moved them and the event was missed.
    await Promise.all(
      mine.filter((x) => Date.parse(x.startAt) > Date.now() - 864e5).slice(0, 10).map(async (x) => {
        try {
          const live = await square.getBooking(x.id);
          if (live) {
            db.saveBooking(x.id, { status: live.status, version: live.version, startAt: live.start_at });
            Object.assign(x, { status: live.status, version: live.version, startAt: live.start_at });
          }
          // Just back from paying the deposit: Square's event may not have arrived yet.
          if (x.deposit && !x.deposit.paid) {
            const paid = await square.paymentForOrder(x.deposit.orderId);
            if (paid?.paymentId) {
              x.deposit = { ...x.deposit, paid: true, paymentId: paid.paymentId, paidAt: new Date().toISOString() };
              db.saveBooking(x.id, { deposit: x.deposit });
            }
          }
        } catch {}
      }),
    );
    return [200, { ok: true, bookings: mine.map((x) => bookingView(x, x.id, locs.find((l) => l.id === x.locationId), b.allowCancel)) }];
  },

  'POST /v1/bookings/cancel': async (req, input) => {
    const { installId, bookingId } = input;
    if (!isInstallId(installId) || typeof bookingId !== 'string') return [400, { ok: false, reason: 'bad_request' }];
    const mine = db.getBooking(bookingId);
    const accountId = auth.accountFromRequest(req)?.id;
    if (!mine || (mine.installId !== installId && !(accountId && mine.accountId === accountId))) return [404, { ok: false, reason: 'not_found' }];
    const b = await square.bookingSetup();
    if (!b.allowCancel) return [403, { ok: false, reason: 'call_store' }];
    // The deposit policy: cancel 24 hours or more ahead and it comes back; later, it is kept.
    // A suit paid in full: everything back 24+ hours ahead; later, the deposit amount is kept and the rest refunded.
    const dep = mine.deposit;
    const early = Date.parse(mine.startAt) - Date.now() >= 24 * 3600e3;
    const kept = dep ? (dep.full ? Math.min(dep.keep ?? 15000, dep.amount) : dep.amount) : 0;
    if (dep?.paid && !dep.refunded && !early && input.keepDeposit !== true) return [409, { ok: false, reason: 'deposit_kept', amount: kept, refund: dep.amount - kept }];
    try {
      const live = await square.getBooking(bookingId);
      const done = await square.cancelBooking(bookingId, live.version);
      db.saveBooking(bookingId, { status: done.status, version: done.version, cancelledInApp: true });
    } catch (e) {
      log('cancel failed', e.message);
      return [502, { ok: false, reason: 'call_store' }];
    }
    let refunded = false;
    const refundCents = dep?.paid && !dep.refunded ? (early ? dep.amount : dep.amount - kept) : 0;
    if (refundCents > 0) {
      try {
        const paymentId = dep.paymentId || (await square.paymentForOrder(dep.orderId))?.paymentId;
        await square.refundPayment({
          paymentId,
          amount: refundCents,
          reason: early ? 'Appointment cancelled 24+ hours ahead in the Nyoni Couture app' : `Custom suit cancelled within 24 hours in the Nyoni Couture app: ${formatUsd(kept)} deposit kept`,
        });
        db.saveBooking(bookingId, { deposit: { ...dep, refunded: true, refundedAmount: refundCents, refundedAt: new Date().toISOString() } });
        refunded = true;
      } catch (e) {
        // The time is cancelled either way; staff refund it by hand.
        log('deposit refund failed', e.message);
        db.saveBooking(bookingId, { deposit: { ...dep, refundFailed: true } });
      }
    }
    if (mine.sheetToken) sheets.removeSheet(mine.sheetToken);
    return [200, { ok: true, refunded, refundedAmount: refunded ? refundCents : 0, refundPending: refundCents > 0 && !refunded }];
  },

  'GET /v1/inbox': async (req) => {
    const installId = req.headers['x-install-id'];
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    return [200, { ok: true, messages: db.inboxFor(installId) }];
  },

  // ---- Custom suit fabrics ----
  'GET /v1/catalog/fabrics': async () => [200, { ok: true, fabrics: catalog.fabrics() }],

  'GET /v1/catalog/image': async (req, res) => {
    const img = catalog.image(new URL(req.url, 'http://x').searchParams.get('f'));
    if (!img) return [404, { ok: false, reason: 'not_found' }];
    // The files only change with a new deploy, so phones can keep them for a week.
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' });
    res.end(img);
    return null;
  },

  // A fabric in one jacket look. Made once by the image API if nobody has made it yet.
  'GET /v1/catalog/remote': async (req, res) => {
    const img = await catalog.remoteImage(new URL(req.url, 'http://x').searchParams.get('u'));
    if (!img) return [404, { ok: false, reason: 'not_found' }];
    res.writeHead(200, { 'content-type': img[0] === 0x89 ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=2592000', 'access-control-allow-origin': '*' });
    res.end(img);
    return null;
  },

  'GET /v1/catalog/look': async (req, res) => {
    const q = new URL(req.url, 'http://x').searchParams;
    const fabric = catalog.fabricById(q.get('fabric'));
    const key = q.get('look') || '';
    if (!fabric || !looks.allowed(fabric.look, key)) return [404, { ok: false, reason: 'not_found' }];
    let img = looks.existingLook(fabric.id, key);
    if (!img) {
      if (!looks.canMakeLooks()) return [404, { ok: false, reason: 'not_made' }];
      if (!lookBudget()) return [429, { ok: false, reason: 'busy' }];
      img = await looks.makeLook(fabric.id, key).catch(() => null);
      if (!img) return [502, { ok: false, reason: 'not_made' }];
      log('look made', `${fabric.id}/${key}`);
    }
    res.writeHead(200, { 'content-type': img[0] === 0x89 ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' });
    res.end(img);
    return null;
  },

  // Staff: how many looks have photos, and the next ones to make by hand.
  'GET /v1/admin/looks': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    const list = catalog.fabrics();
    return [200, { ok: true, ...looks.coverage(list), canMake: looks.canMakeLooks() }];
  },

  'GET /v1/designs/sheet': async (req, res) => {
    const token = new URL(req.url, 'http://x').searchParams.get('t');
    const sheet = sheets.readSheet(token);
    res.writeHead(sheet ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' });
    res.end(sheet ? sheets.sheetPage(token, sheet) : '<!doctype html><meta charset="utf-8"><title>Not found</title><p>This design sheet is no longer available.</p>');
    return null;
  },

  'GET /v1/designs/photo': async (req, res) => {
    const token = new URL(req.url, 'http://x').searchParams.get('t');
    const img = sheets.readPhoto(token);
    if (!img) return [404, { ok: false, reason: 'not_found' }];
    res.writeHead(200, { 'content-type': img[0] === 0xff ? 'image/jpeg' : 'image/png', 'cache-control': 'private, max-age=3600' });
    res.end(img);
    return null;
  },

  'GET /v1/shop/thanks': async (req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Thank you · Nyoni Couture</title>
<body style="margin:0;background:#0B0B0C;color:#F4F0E8;font:17px/1.5 -apple-system,system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px">
<div style="max-width:420px"><h1 style="font:400 34px/1.15 Georgia,serif;margin:0 0 12px">Thank you</h1>
<p style="opacity:.8;margin:0 0 28px">Your order is in. Go back to the Nyoni Couture app to follow it, or close this page.</p>
<a href="nyonicouture://orders" style="display:inline-block;background:#C4A46A;color:#0B0B0C;text-decoration:none;font-weight:600;padding:16px 28px;border-radius:999px">Back to the app</a></div></body></html>`);
    return null;
  },

  'POST /v1/devices': async (req, input) => {
    const { installId, token, platform, prefs, timezone } = input;
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    if (token != null && !isExpoToken(token)) return [400, { ok: false, reason: 'bad_token' }];
    if (!['ios', 'android', 'web'].includes(platform)) return [400, { ok: false, reason: 'bad_request' }];
    const clean = Object.fromEntries(['reminders', 'orders', 'offers'].map((k) => [k, prefs?.[k] === true]));
    const t = input.traits || {};
    const jacket = Number(t.jacketSize);
    db.upsertDevice(installId, {
      token: token ?? null,
      platform,
      prefs: clean,
      timezone: typeof timezone === 'string' ? timezone.slice(0, 64) : null,
      // What segments can use: the scanned jacket size, preferred store, whether they scanned.
      traits: {
        jacketSize: Number.isInteger(jacket) && jacket >= 30 && jacket <= 64 ? jacket : null,
        store: typeof t.store === 'string' && t.store.length <= 40 ? t.store : null,
        scanned: t.scanned === true,
      },
      lastSeenAt: new Date().toISOString(),
    });
    return [200, { ok: true }];
  },

  'DELETE /v1/devices': async (req) => {
    const installId = req.headers['x-install-id'];
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    for (const t of db.sheetTokensFor({ installId })) sheets.removeSheet(t);
    db.removeDevice(installId);
    return [200, { ok: true }];
  },

  'POST /v1/square/events': async (req, input, raw) => {
    if (!bridgeSignatureOk(raw, req.headers['x-nyoni-signature'])) return [401, { ok: false, reason: 'bad_signature' }];
    const did = await handleSquareEvent(input);
    log('square event', input?.type, did);
    return [200, { ok: true, result: did }];
  },

  'POST /v1/auth/email/start': async (req, input) => {
    if (!auth.accountsConfigured()) return [503, { ok: false, reason: 'accounts_off' }];
    const r = await auth.startEmail(input.email);
    log('auth code', r.ok ? 'sent' : r.reason);
    return [r.ok ? 200 : r.reason === 'bad_email' ? 400 : r.reason === 'too_many_codes' ? 429 : 502, r];
  },

  'POST /v1/auth/email/verify': async (req, input) => {
    if (!auth.accountsConfigured()) return [503, { ok: false, reason: 'accounts_off' }];
    const r = await auth.verifyEmail(input.email, input.code, isInstallId(input.installId) ? input.installId : null);
    log('auth verify', r.ok ? (r.isNew ? 'new account' : 'signed in') : r.reason);
    return [r.ok ? 200 : 400, r];
  },

  'POST /v1/auth/apple': async (req, input) => {
    if (!auth.accountsConfigured()) return [503, { ok: false, reason: 'accounts_off' }];
    const name = { firstName: String(input.firstName || '').slice(0, 60), lastName: String(input.lastName || '').slice(0, 60) };
    const r = await auth.appleSignIn(input.identityToken, name, isInstallId(input.installId) ? input.installId : null);
    log('auth apple', r.ok ? (r.isNew ? 'new account' : 'signed in') : r.reason);
    return [r.ok ? 200 : 400, r];
  },

  'POST /v1/auth/sign-out': async (req) => {
    const account = auth.accountFromRequest(req);
    if (!account) return [401, { ok: false, reason: 'signed_out' }];
    return [200, auth.signOut(account)];
  },

  'GET /v1/account': async (req) => {
    const account = auth.accountFromRequest(req);
    if (!account) return [401, { ok: false, reason: 'signed_out' }];
    return [200, await auth.me(account)];
  },

  'POST /v1/account/profile': async (req, input) => {
    const account = auth.accountFromRequest(req);
    if (!account) return [401, { ok: false, reason: 'signed_out' }];
    const r = await auth.saveProfile(account, input.profile);
    return [r.ok ? 200 : 400, r];
  },

  'DELETE /v1/account': async (req) => {
    const account = auth.accountFromRequest(req);
    if (!account) return [401, { ok: false, reason: 'signed_out' }];
    const r = await auth.deleteAccount(account);
    log('account delete', r.ok ? 'deleted' : r.reason);
    return [r.ok ? 200 : 403, r];
  },

  // Kept for scripts/announce.mjs: everyone who opted in to offers, optionally filtered.
  'POST /v1/push/broadcast': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    const msg = cleanMessage(input);
    if (!msg) return [400, { ok: false, reason: 'bad_request' }];
    if (input.dryRun) return [200, { ok: true, wouldSend: segments.audience(input.filter).length }];
    return [200, { ok: true, ...(await sendCampaign({ ...msg, filter: input.filter })) }];
  },

  'GET /admin': async (req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
    res.end(ADMIN_HTML);
    return null;
  },

  // ---- Factory orders (staff) ----
  // Bookings that came with a design, and the factory order each would make.
  'GET /v1/admin/factory/orders': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    const list = db.allBookings().filter((b) => b.factoryInput).sort((a, b) => (a.startAt < b.startAt ? 1 : -1)).slice(0, 50);
    return [200, {
      ok: true,
      sending: factoryOrdersOn(),
      orders: list.map((b) => {
        const built = buildOrder(b.factoryInput);
        return { bookingId: b.id, customer: b.factoryInput.customer, design: b.designTitle, startAt: b.startAt, status: b.status, sent: b.factoryOrder || null, problems: built.problems, notes: built.notes, order: built.order };
      }),
    }];
  },

  // Sends one to the factory. Off until FACTORY_ORDERS=on is set, so nothing reaches the factory by accident.
  'POST /v1/admin/factory/send': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    if (!factoryOrdersOn()) return [403, { ok: false, reason: 'sending_off' }];
    const b = db.getBooking(String(input.bookingId || ''));
    if (!b?.factoryInput) return [404, { ok: false, reason: 'not_found' }];
    if (b.factoryOrder) return [409, { ok: false, reason: 'already_sent', sent: b.factoryOrder }];
    const built = buildOrder(b.factoryInput);
    if (built.problems.length) return [400, { ok: false, reason: 'problems', problems: built.problems }];
    try {
      const r = await factory.call('POST', '/api/add_order_mx', built.order);
      db.saveBooking(b.id, { factoryOrder: { orderId: r.orderid ?? null, sentAt: new Date().toISOString() } });
      log('factory order', b.id, r.orderid);
      return [200, { ok: true, orderId: r.orderid ?? null }];
    } catch (e) {
      log('factory order failed', e.message);
      return [502, { ok: false, reason: 'factory', message: e.message }];
    }
  },

  // ---- Factory catalog (staff) ----
  'GET /v1/admin/factory': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    return [200, { ok: true, ...factory.syncStatus(), files: factory.listRaw() }];
  },

  'GET /v1/admin/factory/raw': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    const name = new URL(req.url, 'http://x').searchParams.get('name') || '';
    const data = factory.readRaw(name);
    return data ? [200, { ok: true, name, data }] : [404, { ok: false, reason: 'not_found' }];
  },

  'POST /v1/admin/factory/sync': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    if (!factory.factoryConfigured()) return [503, { ok: false, reason: 'factory_off' }];
    factory.syncCatalog().then((r) => log('factory sync', `styles=${r.styleCodes} failed=${r.failed.length}`)).catch((e) => console.error('factory sync failed', e?.message));
    return [202, { ok: true, started: true }];
  },

  'POST /v1/admin/factory/options': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    if (!factory.factoryConfigured()) return [503, { ok: false, reason: 'factory_off' }];
    try {
      return [200, { ok: true, data: await factory.optionChoices(input) }];
    } catch (e) {
      return [502, { ok: false, reason: e.message }];
    }
  },

  'GET /v1/admin/overview': async (req) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    let shop = null;
    try {
      shop = square.squareConfigured() ? await square.shop() : null;
    } catch {}
    const sizes = [...new Set(db.allDevices().map((d) => d.traits?.jacketSize).filter(Boolean))].sort((a, b) => a - b);
    return [200, {
      ok: true,
      overview: segments.overview(),
      options: {
        stores: shop?.locations.map((l) => ({ id: l.id, name: l.name })) ?? [],
        categories: shop?.categories.map((c) => c.name) ?? [],
        jacketSizes: sizes,
      },
      segments: db.listSegments(),
      campaigns: db.listCampaigns().slice(0, 50),
    }];
  },

  'POST /v1/admin/audience': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    return [200, { ok: true, ...segments.breakdown(segments.audience(input.filter)) }];
  },

  'POST /v1/admin/send': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    const msg = cleanMessage(input);
    if (!msg) return [400, { ok: false, reason: 'bad_request' }];
    return [200, { ok: true, ...(await sendCampaign({ ...msg, filter: input.filter, segmentName: input.segmentName })) }];
  },

  'POST /v1/admin/segments': async (req, input) => {
    if (!adminOk(req)) return [401, { ok: false, reason: 'unauthorized' }];
    if (input.delete && typeof input.id === 'string') {
      db.removeSegment(input.id);
      return [200, { ok: true }];
    }
    const name = String(input.name || '').trim().slice(0, 60);
    if (!name) return [400, { ok: false, reason: 'bad_request' }];
    const seg = db.saveSegment({ id: typeof input.id === 'string' ? input.id : crypto.randomUUID(), name, filter: segments.cleanFilter(input.filter), updatedAt: new Date().toISOString() });
    return [200, { ok: true, segment: seg }];
  },

  'POST /v1/push/opened': async (req, input) => {
    if (!isInstallId(input.installId) || typeof input.campaignId !== 'string') return [400, { ok: false, reason: 'bad_request' }];
    db.markOpened(input.campaignId, input.installId);
    return [200, { ok: true }];
  },

  'POST /v1/woo/events': async (req, input, raw) => {
    if (!bridgeSignatureOk(raw, req.headers['x-nyoni-signature'])) return [401, { ok: false, reason: 'bad_signature' }];
    const did = await handleWooEvent(input);
    log('woo event', input?.status, did);
    return [200, { ok: true, result: did }];
  },

  'POST /v1/shop/watch': async (req, input) => {
    const { installId, variationId } = input;
    if (!isInstallId(installId) || typeof variationId !== 'string') return [400, { ok: false, reason: 'bad_request' }];
    if (input.on === false) {
      db.removeWatch(installId, variationId);
      return [200, { ok: true }];
    }
    const shop = await square.shop();
    const item = shop.items.find((i) => i.variations.some((v) => v.id === variationId));
    if (!item) return [404, { ok: false, reason: 'not_found' }];
    if (!db.getDevice(installId)) db.upsertDevice(installId, { token: null, prefs: { reminders: false, orders: false, offers: false } });
    db.addWatch(installId, variationId, { itemId: item.id });
    return [200, { ok: true }];
  },

  'GET /v1/shop/watches': async (req) => {
    const installId = req.headers['x-install-id'];
    if (!isInstallId(installId)) return [400, { ok: false, reason: 'bad_request' }];
    return [200, { ok: true, variationIds: db.watchesFor(installId).map((w) => w.variationId) }];
  },
};

export const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const path = (req.url || '/').split('?')[0];
  const key = `${req.method} ${path}`;
  const handler = routes[key];
  if (!handler) return send(res, 404, { ok: false, reason: 'not_found' });

  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  // Everyone on a shop's Wi-Fi shares one address, so a phone with the tailor code gets 10x
  // the limit; a fitting day of 20 scans would otherwise be blocked after 12.
  const boost = tailorCodeOk(req.headers['x-tailor-code'] || '') ? 10 : 1;
  if (!allowed(ip, key, boost)) return send(res, 429, { ok: false, reason: 'rate_limited' });

  let input = {};
  let raw = '';
  if (req.method === 'POST') {
    try {
      raw = await readBody(req);
      input = JSON.parse(raw || '{}');
    } catch (e) {
      return send(res, e.message === 'too_large' ? 413 : 400, { ok: false, reason: 'bad_request' });
    }
  }

  try {
    const out = req.method === 'POST' ? await handler(req, input, raw) : await handler(req, res);
    if (out) send(res, out[0], out[1]);
  } catch (e) {
    console.error(key, 'failed', e?.name, e?.message?.slice(0, 80));
    if (!res.headersSent) send(res, 502, { ok: false, reason: 'upstream' });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, () => console.log(`Nyoni Couture API on :${PORT}`));
  // The full Square catalog takes ~10 s to page through, so load it at startup and keep it
  // fresh in the background; customers then always get the shop from memory.
  if (square.squareConfigured()) {
    // Each refresh also tells anyone waiting for a size that has come back into stock.
    const warm = () =>
      square
        .shop()
        .then((shop) => checkBackInStock(shop))
        .then((told) => told.length && log('back in stock', `told=${told.length}`))
        .catch((e) => console.error('shop warm-up failed', e?.message))
        .then(() => expireDeposits())
        .then((r) => r?.length && log('deposits expired', `released=${r.length}`))
        .then(() => remindFittings())
        .then((r) => r?.length && log('fitting reminders', `sent=${r.length}`))
        .catch((e) => console.error('fitting reminders failed', e?.message));
    warm();
    setInterval(warm, 90_000).unref();
  }
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => (db.flush(), process.exit(0)));
}
