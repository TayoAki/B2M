import crypto from 'node:crypto';
// Square: the shop's catalog, stock per store, checkout links and order status.
// The access token lives only in SQUARE_ACCESS_TOKEN on the server, never in the app.
const BASE = process.env.SQUARE_BASE_URL || 'https://connect.squareup.com';
const VERSION = '2025-10-16';
const token = () => process.env.SQUARE_ACCESS_TOKEN || '';

export const squareConfigured = () => !!token();

let fetchImpl = (...a) => fetch(...a);
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
  cache.clear();
  inflight.clear();
}

async function sq(path, body) {
  const res = await fetchImpl(`${BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token()}`, 'square-version': VERSION, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data?.errors?.[0]?.code || `square_${res.status}`);
    e.status = res.status;
    throw e;
  }
  return data;
}

const cache = new Map();
const inflight = new Map();
async function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  // While a refresh is running, everyone waits for that one rather than starting another.
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const value = await load();
      cache.set(key, { at: Date.now(), value });
      return value;
    } catch (e) {
      if (hit) return hit.value; // serve the last good copy if Square is briefly unreachable
      throw e;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  // A stale copy is better than a wait: refresh in the background and answer now.
  if (hit) return hit.value;
  return p;
}

/**
 * Stores the app leaves out even though Square still lists them: names containing any of
 * these words (comma-separated, any case). Default: Houston. Set HIDDEN_STORES to change it,
 * or to "none" to show every store.
 */
const hiddenStores = () =>
  (process.env.HIDDEN_STORES ?? 'Houston')
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w && w !== 'none');
export const isHiddenStore = (name) => hiddenStores().some((w) => String(name || '').toLowerCase().includes(w));

/** Active physical stores the app offers: shop stock, bookings, store picker. */
export const locations = () =>
  cached('locations', 60 * 60 * 1000, async () => {
    const { locations: all = [] } = await sq('/v2/locations');
    return all
      .filter((l) => l.status === 'ACTIVE' && l.type === 'PHYSICAL' && !isHiddenStore(l.name))
      .map((l) => ({
        id: l.id,
        name: l.name,
        address: [l.address?.address_line_1, l.address?.locality, l.address?.administrative_district_level_1].filter(Boolean).join(', '),
        timezone: l.timezone,
        hours: (l.business_hours?.periods || []).map((p) => ({ day: p.day_of_week, start: p.start_local_time, end: p.end_local_time })),
      }));
  });

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const hm = (t) => {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + (m || 0);
};
/**
 * Is a slot of this length inside the store's opening hours, in its own time zone? A store with
 * no hours in Square is treated as open 8 AM to 9 PM. Staff calendars can allow times the store is
 * shut (an overnight shift left in a schedule), so this keeps those away from customers.
 */
export function withinHours(loc, iso, minutes) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: loc?.timezone || 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  const day = DAYS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)];
  const start = Number(parts.hour) * 60 + Number(parts.minute);
  // Never earlier than 8 AM or later than 9 PM, whatever the hours say (a 12 AM typo for 12 PM happens).
  const earliest = Number(process.env.FITTING_EARLIEST_HOUR || 8) * 60;
  const latest = Number(process.env.FITTING_LATEST_HOUR || 21) * 60;
  if (start < earliest || start + (minutes || 0) > latest) return false;
  if (!loc?.hours?.length) return true;
  return loc.hours.some((p) => p.day === day && start >= hm(p.start) && start + (minutes || 0) <= (hm(p.end) || 24 * 60));
}

/** Reads the US jacket size out of names like "40us - 50eu", "44us/54eu" or "38us/48eu - Navy". */
export function jacketSizeOf(name) {
  const m = /\b(\d{2})\s*us\b/i.exec(name || '');
  return m ? Number(m[1]) : null;
}

const cleanName = (n) => (n || '').replace(/,\s*$/, '').trim();

/** Items marked visible online in Square, simplified for the app. */
export const catalog = () =>
  cached('catalog', 10 * 60 * 1000, async () => {
    const objects = [];
    let cursor;
    do {
      const d = await sq(`/v2/catalog/list?types=ITEM,CATEGORY,IMAGE${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      objects.push(...(d.objects || []));
      cursor = d.cursor;
    } while (cursor);
    const cats = Object.fromEntries(objects.filter((o) => o.type === 'CATEGORY').map((o) => [o.id, o.category_data?.name]));
    const imgs = Object.fromEntries(objects.filter((o) => o.type === 'IMAGE').map((o) => [o.id, o.image_data?.url]));
    const items = [];
    for (const o of objects) {
      const d = o.item_data;
      if (o.type !== 'ITEM' || o.is_deleted || !d || d.is_archived) continue;
      if (d.ecom_visibility !== 'VISIBLE' || (d.product_type && d.product_type !== 'REGULAR')) continue;
      const variations = (d.variations || [])
        .filter((v) => !v.is_deleted && v.item_variation_data?.price_money?.amount > 0 && v.item_variation_data?.sellable !== false)
        .map((v) => {
          const vd = v.item_variation_data;
          return {
            id: v.id,
            name: cleanName(vd.name) || 'One size',
            price: vd.price_money.amount,
            currency: vd.price_money.currency,
            jacketSize: jacketSizeOf(vd.name),
            tracked: vd.track_inventory !== false,
          };
        });
      if (!variations.length) continue;
      const catId = d.categories?.[0]?.id || d.category_id;
      items.push({
        id: o.id,
        name: d.name,
        description: (d.description_plaintext || '').trim().slice(0, 1500),
        category: cats[catId] || 'Other',
        images: (d.image_ids || []).map((id) => imgs[id]).filter(Boolean).slice(0, 6),
        variations,
        presentAtAll: o.present_at_all_locations !== false,
        presentAt: o.present_at_location_ids || [],
        absentAt: o.absent_at_location_ids || [],
      });
    }
    return items;
  });

/** In-stock quantity per variation per store. */
export const stock = (variationIds, locationIds) =>
  cached('stock', 2 * 60 * 1000, async () => {
    const out = {};
    for (let i = 0; i < variationIds.length; i += 500) {
      let cursor;
      do {
        const d = await sq('/v2/inventory/counts/batch-retrieve', {
          catalog_object_ids: variationIds.slice(i, i + 500),
          location_ids: locationIds,
          states: ['IN_STOCK'],
          ...(cursor ? { cursor } : {}),
        });
        for (const c of d.counts || []) {
          const q = Math.floor(Number(c.quantity) || 0);
          if (q > 0) (out[c.catalog_object_id] ??= {})[c.location_id] = q;
        }
        cursor = d.cursor;
      } while (cursor);
    }
    return out;
  });

// Suits first, then what goes with them.
const ORDER = ['Two Piece', 'Three Piece Suit', 'Double Breasted', 'Tuxedo', 'Blazers', 'Trousers', 'Dress Shirts', 'Traditional Wear', 'Neck Tie', 'Bow Tie', 'Pocket Squares'];

/** Everything the shop screen needs, with stock merged in. */
export async function shop() {
  const [locs, items] = await Promise.all([locations(), catalog()]);
  const ids = locs.map((l) => l.id);
  const counts = await stock(items.flatMap((i) => i.variations.map((v) => v.id)), ids);
  const merged = items.map((i) => {
    const sold = i.presentAtAll ? ids.filter((id) => !i.absentAt.includes(id)) : ids.filter((id) => i.presentAt.includes(id));
    const variations = i.variations.map((v) => {
      const s = Object.fromEntries(Object.entries(counts[v.id] || {}).filter(([loc]) => sold.includes(loc)));
      const total = Object.values(s).reduce((a, b) => a + b, 0);
      return { ...v, stock: s, available: v.tracked ? total > 0 : true };
    });
    const { presentAtAll, presentAt, absentAt, ...rest } = i;
    return { ...rest, variations, available: variations.some((v) => v.available), soldAt: sold };
  });
  const byCat = {};
  for (const i of merged) byCat[i.category] = (byCat[i.category] || 0) + 1;
  const categories = Object.keys(byCat).sort((a, b) => {
    const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || byCat[b] - byCat[a];
  });
  return { locations: locs, categories: categories.map((name) => ({ name, count: byCat[name] })), items: merged };
}

/**
 * Creates a Square-hosted checkout for one or more items. Pickup orders go to the chosen store;
 * delivery asks for a shipping address at checkout. Tipping is off (Square's US default is 15%).
 */
export async function createCheckout({ lines, variationId, quantity, locationId, delivery, redirectUrl, note, idempotencyKey, buyerEmail, taxPercent = 0, taxName = 'Sales tax', shipping = 0, taxShipping = false }) {
  const d = await sq('/v2/online-checkout/payment-links', {
    idempotency_key: idempotencyKey,
    order: {
      location_id: locationId,
      reference_id: 'nyoni-app',
      line_items: (lines || [{ variationId, quantity }]).map((l) => ({ catalog_object_id: l.variationId, quantity: String(l.quantity) })),
      // Tax and shipping come from server/catalog/charges.json, the same rules the app shows,
      // so Square's own item taxes are not added on top.
      pricing_options: { auto_apply_taxes: false },
      ...(taxPercent > 0 ? { taxes: [{ uid: 'sales-tax', name: taxName.slice(0, 60), percentage: String(taxPercent), scope: 'ORDER' }] } : {}),
      ...(shipping > 0
        ? { service_charges: [{ uid: 'shipping', name: 'Shipping', amount_money: { amount: shipping, currency: 'USD' }, calculation_phase: 'SUBTOTAL_PHASE', taxable: !!taxShipping && taxPercent > 0 }] }
        : {}),
    },
    checkout_options: {
      allow_tipping: false,
      ask_for_shipping_address: !!delivery,
      redirect_url: redirectUrl,
    },
    payment_note: note.slice(0, 500),
    ...(buyerEmail ? { pre_populated_data: { buyer_email: buyerEmail } } : {}),
  });
  const link = d.payment_link || {};
  if (!link.url || !link.order_id) throw new Error('no_link');
  return { url: link.url, orderId: link.order_id, linkId: link.id };
}

/** Square customers with this email, e.g. from in-store purchases or invoices. */
export async function customersByEmail(email) {
  const { customers = [] } = await sq('/v2/customers/search', {
    query: { filter: { email_address: { exact: email } } },
    limit: 10,
  });
  return customers.map((c) => c.id);
}

/** Current state of orders, for the My orders screen. */
export async function getOrders(ids) {
  if (!ids.length) return [];
  const { orders = [] } = await sq('/v2/orders/batch-retrieve', { order_ids: ids.slice(0, 100) });
  return orders;
}

export const getOrder = async (id) => (await getOrders([id]))[0] ?? null;

// ---- Fittings (Square Appointments) ----

/** Is online booking set up in Square, and what can be booked where. */
export const bookingSetup = () =>
  cached('bookingSetup', 10 * 60 * 1000, async () => {
    const out = { enabled: false, locations: [], services: [], teamMembers: 0, reason: null };
    try {
      const biz = (await sq('/v2/bookings/business-booking-profile')).business_booking_profile || {};
      out.enabled = !!biz.booking_enabled;
      out.allowCancel = !!biz.allow_user_cancel;
      out.policy = biz.booking_policy || null;
      out.settings = biz.business_appointment_settings || null;
      const lp = (await sq('/v2/bookings/location-booking-profiles?limit=100')).location_booking_profiles || [];
      out.locations = lp.filter((l) => l.online_booking_enabled).map((l) => l.location_id);
      out.bookingSites = Object.fromEntries(lp.filter((l) => l.booking_site_url).map((l) => [l.location_id, l.booking_site_url]));
      const tm = (await sq('/v2/bookings/team-member-booking-profiles?bookable_only=true&limit=100')).team_member_booking_profiles || [];
      out.teamMembers = tm.length;
      out.team = Object.fromEntries(tm.map((t) => [t.team_member_id, t.display_name || 'A Nyoni stylist']));
      const { items = [] } = await sq('/v2/catalog/search-catalog-items', { product_types: ['APPOINTMENTS_SERVICE'], limit: 100 });
      out.services = items.flatMap((i) =>
        (i.item_data?.variations || [])
          .filter((v) => v.item_variation_data?.available_for_booking)
          .map((v) => ({
            id: v.id,
            version: v.version,
            name: i.item_data.name + (i.item_data.variations.length > 1 ? ` · ${v.item_variation_data.name}` : ''),
            description: i.item_data.description_plaintext || '',
            minutes: Math.round((v.item_variation_data.service_duration || 0) / 60000),
            price: v.item_variation_data.price_money?.amount ?? null,
            itemId: i.id,
            teamMembers: (v.item_variation_data.team_member_ids || []).length,
            locations: i.present_at_all_locations ? null : i.present_at_location_ids || [],
          })),
      );
    } catch (e) {
      out.reason = e.message;
    }
    return out;
  });

/** Open times for one service at one store, between two ISO times (at most 31 days apart). */
export async function availability({ serviceId, locationId, startAt, endAt }) {
  const { availabilities = [] } = await sq('/v2/bookings/availability/search', {
    query: {
      filter: {
        start_at_range: { start_at: startAt, end_at: endAt },
        location_id: locationId,
        segment_filters: [{ service_variation_id: serviceId }],
      },
    },
  });
  return availabilities.map((a) => ({
    startAt: a.start_at,
    segments: (a.appointment_segments || []).map((g) => ({
      duration_minutes: g.duration_minutes,
      service_variation_id: g.service_variation_id,
      service_variation_version: g.service_variation_version,
      team_member_id: g.team_member_id,
    })),
  }));
}

/**
 * Open times over the next few days, searched two days at a time (a long search returns only a
 * sample) and kept for two minutes so the list doesn't change every time it is opened.
 */
export const openTimes = ({ serviceId, locationId, days = 14 }) =>
  cached(`open:${serviceId}:${locationId}`, 2 * 60 * 1000, async () => {
    const start = new Date();
    start.setUTCMinutes(0, 0, 0);
    const windows = [];
    for (let d = 0; d < days; d += 2) windows.push([start.getTime() + d * 864e5, start.getTime() + Math.min(d + 2, days) * 864e5]);
    const parts = await Promise.all(
      windows.map(([a, z]) => availability({ serviceId, locationId, startAt: new Date(a).toISOString(), endAt: new Date(z).toISOString() }).catch(() => [])),
    );
    return parts.flat().sort((x, y) => (x.startAt < y.startAt ? -1 : 1));
  });

/** Finds the Square customer with this email, or creates one. */
export async function findOrCreateCustomer({ email, givenName, familyName, phone }) {
  const ids = await customersByEmail(email);
  if (ids.length) return ids[0];
  const { customer } = await sq('/v2/customers', {
    idempotency_key: crypto.randomUUID(),
    email_address: email,
    given_name: givenName || undefined,
    family_name: familyName || undefined,
    phone_number: phone || undefined,
    reference_id: 'nyoni-app',
  });
  return customer.id;
}

export async function createBooking({ startAt, locationId, customerId, note, segments, idempotencyKey }) {
  const { booking } = await sq('/v2/bookings', {
    idempotency_key: idempotencyKey,
    booking: { start_at: startAt, location_id: locationId, customer_id: customerId, customer_note: note || undefined, appointment_segments: segments },
  });
  return booking;
}

export const getBooking = async (id) => (await sq(`/v2/bookings/${encodeURIComponent(id)}`)).booking;

export async function cancelBooking(id, version) {
  const { booking } = await sq(`/v2/bookings/${encodeURIComponent(id)}/cancel`, { idempotency_key: crypto.randomUUID(), booking_version: version });
  return booking;
}

/** A Square checkout for a deposit (an amount, not a catalog item). */
export async function createDepositLink({ locationId, amount, name, note, redirectUrl, buyerEmail, idempotencyKey }) {
  const d = await sq('/v2/online-checkout/payment-links', {
    idempotency_key: idempotencyKey,
    order: {
      location_id: locationId,
      reference_id: 'nyoni-app-deposit',
      line_items: [{ name: name.slice(0, 120), quantity: '1', base_price_money: { amount, currency: 'USD' } }],
    },
    checkout_options: { allow_tipping: false, redirect_url: redirectUrl },
    payment_note: note.slice(0, 500),
    ...(buyerEmail ? { pre_populated_data: { buyer_email: buyerEmail } } : {}),
  });
  const link = d.payment_link || {};
  if (!link.url || !link.order_id) throw new Error('no_link');
  return { url: link.url, orderId: link.order_id };
}

/** The payment that paid an order, if it is paid. */
export async function paymentForOrder(orderId) {
  const o = (await getOrders([orderId]))[0];
  const tender = o?.tenders?.find((t) => t.payment_id);
  return tender ? { paymentId: tender.payment_id, amount: tender.amount_money?.amount ?? null, state: o.state } : null;
}

export async function refundPayment({ paymentId, amount, reason }) {
  const { refund } = await sq('/v2/refunds', {
    idempotency_key: crypto.randomUUID(),
    payment_id: paymentId,
    amount_money: { amount, currency: 'USD' },
    reason: reason.slice(0, 192),
  });
  return refund;
}
