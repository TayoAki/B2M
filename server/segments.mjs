// Who a staff announcement goes to. A segment is a filter over what the server knows about
// each phone; marketing always also requires the phone's "New arrivals and offers" opt-in.
import * as db from './state.mjs';

const DAY = 24 * 60 * 60 * 1000;
const ints = (a, lo, hi) => (Array.isArray(a) ? [...new Set(a.map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))] : []);
const strs = (a, max = 40) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string' && x.length <= 120))].slice(0, max) : []);
const tri = (v) => (v === 'yes' || v === 'no' ? v : null);
const days = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= 3650 ? Number(v) : null);

/** Keeps only known fields with sensible values. An empty filter means everyone opted in. */
export function cleanFilter(f = {}) {
  return {
    jacketSizes: ints(f.jacketSizes, 30, 64),
    stores: strs(f.stores),
    platforms: strs(f.platforms).filter((p) => ['ios', 'android'].includes(p)),
    scanned: tri(f.scanned),
    signedIn: tri(f.signedIn),
    bought: strs(f.bought),
    notBought: strs(f.notBought),
    purchased: tri(f.purchased),
    activeWithinDays: days(f.activeWithinDays),
    inactiveForDays: days(f.inactiveForDays),
    noPurchaseForDays: days(f.noPurchaseForDays),
  };
}

/** Paid app orders for a phone, including ones placed on other phones signed in to its account. */
function paidOrders(device, orders) {
  return orders.filter((o) => (o.installId === device.id || (device.accountId && o.accountId === device.accountId)) && o.notified?.includes('paid') && o.kind !== 'deposit');
}

export function matches(device, f, orders = db.allOrders(), now = Date.now()) {
  const t = device.traits || {};
  if (f.jacketSizes.length && !f.jacketSizes.includes(t.jacketSize)) return false;
  if (f.stores.length) {
    const mine = paidOrders(device, orders).map((o) => o.locationId);
    if (!f.stores.includes(t.store) && !mine.some((s) => f.stores.includes(s))) return false;
  }
  if (f.platforms.length && !f.platforms.includes(device.platform)) return false;
  if (f.scanned && (f.scanned === 'yes') !== !!t.scanned) return false;
  if (f.signedIn && (f.signedIn === 'yes') !== !!device.accountId) return false;
  const paid = paidOrders(device, orders);
  if (f.purchased && (f.purchased === 'yes') !== paid.length > 0) return false;
  const cats = new Set(paid.flatMap((o) => o.categories || [o.category]).filter(Boolean));
  if (f.bought.length && !f.bought.some((c) => cats.has(c))) return false;
  if (f.notBought.length && f.notBought.some((c) => cats.has(c))) return false;
  const seen = Date.parse(device.lastSeenAt || device.updatedAt || 0) || 0;
  if (f.activeWithinDays && now - seen > f.activeWithinDays * DAY) return false;
  if (f.inactiveForDays && now - seen < f.inactiveForDays * DAY) return false;
  if (f.noPurchaseForDays) {
    const last = Math.max(0, ...paid.map((o) => Date.parse(o.createdAt) || 0));
    if (last && now - last < f.noPurchaseForDays * DAY) return false;
  }
  return true;
}

/** Phones that would get a marketing message for this filter. */
export function audience(filter) {
  const f = cleanFilter(filter);
  const orders = db.allOrders();
  return db.allDevices().filter((d) => d.token && d.prefs?.offers && matches(d, f, orders));
}

/** Counts by platform, store and size, so staff can see who a segment reaches. */
export function breakdown(devices) {
  const by = (key) => devices.reduce((m, d) => ((m[key(d) ?? 'unknown'] = (m[key(d) ?? 'unknown'] || 0) + 1), m), {});
  return {
    total: devices.length,
    platform: by((d) => d.platform),
    store: by((d) => d.traits?.store),
    jacketSize: by((d) => d.traits?.jacketSize),
  };
}

/** How many phones exist at all, and how many can get marketing, for the staff page header. */
export function overview() {
  const all = db.allDevices();
  return {
    phones: all.length,
    withNotifications: all.filter((d) => d.token).length,
    optedInToOffers: all.filter((d) => d.token && d.prefs?.offers).length,
    signedIn: all.filter((d) => d.accountId).length,
  };
}
