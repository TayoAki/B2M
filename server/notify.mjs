// What to tell a customer, and when. Square sends events to the WordPress plugin, which
// forwards them here; each is matched to the phone that placed the order (or, for invoices,
// to phones whose purchases were paid by that Square customer).
import { sendPush } from './push.mjs';
import * as db from './state.mjs';
import * as square from './square.mjs';

export const KINDS = ['reminders', 'orders', 'offers'];

let pushImpl = sendPush;
/** For tests. */
export function usePush(f) {
  pushImpl = f;
}

/** Sends to the given phones, honouring each phone's choices for this kind of message. */
export async function notify(devices, kind, { title, body, data }) {
  // The in-app inbox keeps order and fitting updates for everyone involved, offers only for
  // people who opted in to them.
  for (const d of devices) if (kind !== 'offers' || d.prefs?.offers) db.addToInbox(d.id, { title, body, url: data?.url, kind });
  const to = devices.filter((d) => d.token && d.prefs?.[kind]);
  if (!to.length) return { sent: 0, failed: 0 };
  return pushImpl(
    to.map((d) => ({ to: d.token, title, body, data: data || {} })),
    { onDead: db.dropToken },
  );
}

const itemNames = (order) => {
  const names = (order?.line_items || []).map((l) => l.name).filter(Boolean);
  return names.length ? names.join(', ') : 'your order';
};

/** Plain-language status for an order, from Square's order and fulfillment states. */
export function statusOf(order) {
  if (!order) return { label: 'Processing', tone: 'info' };
  if (order.state === 'CANCELED') return { label: 'Cancelled', tone: 'warn' };
  const f = order.fulfillments?.[0];
  const shipped = f?.type === 'SHIPMENT';
  if (f?.state === 'COMPLETED' || order.state === 'COMPLETED') return { label: shipped ? 'Shipped' : 'Collected', tone: 'good' };
  if (f?.state === 'PREPARED') return { label: shipped ? 'Packed, shipping soon' : 'Ready for pickup', tone: 'good' };
  if (order.state === 'OPEN') return { label: 'Paid, being prepared', tone: 'info' };
  if (order.state === 'DRAFT') return { label: 'Not paid yet', tone: 'muted' };
  return { label: 'Processing', tone: 'info' };
}

async function tellOwner(orderId, kind, message) {
  const o = db.getOrder(orderId);
  if (!o) return false;
  if (!db.markNotified(orderId, kind)) return false; // already told them this
  const device = db.getDevice(o.installId);
  if (!device) return false;
  await notify([{ id: o.installId, ...device }], 'orders', { ...message, data: { url: '/orders', orderId } });
  return true;
}

/** Handles one Square webhook event. Returns what it did, for logging. */
export async function handleSquareEvent(event) {
  if (!event || typeof event !== 'object') return 'ignored';
  if (!db.firstTime(event.event_id)) return 'duplicate';
  const obj = event.data?.object || {};

  switch (event.type) {
    case 'payment.created':
    case 'payment.updated': {
      const p = obj.payment;
      if (!p?.order_id || p.status !== 'COMPLETED') return 'ignored';
      const mine = db.getOrder(p.order_id);
      if (!mine) return 'not_ours';
      if (p.customer_id) db.linkCustomer(mine.installId, p.customer_id);
      if (mine.kind === 'deposit') return depositPaid(p.order_id, mine, p);
      const store = mine.delivery ? null : mine.locationName;
      const sent = await tellOwner(p.order_id, 'paid', {
        title: 'Order confirmed',
        body: `Thank you. We have your order for ${mine.itemName}.${store ? ` We'll tell you when it's ready to collect at ${store}.` : " We'll tell you when it ships."}`,
      });
      return sent ? 'paid' : 'already';
    }
    case 'order.fulfillment.updated': {
      const u = obj.order_fulfillment_updated;
      const mine = u?.order_id && db.getOrder(u.order_id);
      if (!mine) return 'not_ours';
      const states = (u.fulfillment_update || []).map((f) => f.new_state);
      if (states.includes('PREPARED')) {
        return (await tellOwner(u.order_id, 'prepared', mine.delivery
          ? { title: 'Packed and nearly on its way', body: `${mine.itemName} is packed and ships soon.` }
          : { title: 'Ready for pickup', body: `${mine.itemName} is ready to collect at ${mine.locationName}.` })) ? 'prepared' : 'already';
      }
      if (states.includes('COMPLETED')) {
        return (await tellOwner(u.order_id, 'completed', mine.delivery
          ? { title: 'Your order has shipped', body: `${mine.itemName} is on its way.` }
          : { title: 'Collected', body: `Enjoy your ${mine.itemName}. Thank you for shopping with Nyoni Couture.` })) ? 'completed' : 'already';
      }
      if (states.includes('CANCELED')) {
        return (await tellOwner(u.order_id, 'canceled', { title: 'Order cancelled', body: `Your order for ${mine.itemName} was cancelled. Contact us if you have questions.` })) ? 'canceled' : 'already';
      }
      return 'ignored';
    }
    case 'order.updated': {
      const u = obj.order_updated;
      const mine = u?.order_id && db.getOrder(u.order_id);
      if (!mine) return 'not_ours';
      if (u.state === 'CANCELED') {
        return (await tellOwner(u.order_id, 'canceled', { title: 'Order cancelled', body: `Your order for ${mine.itemName} was cancelled. Contact us if you have questions.` })) ? 'canceled' : 'already';
      }
      return 'ignored';
    }
    case 'invoice.published':
    case 'invoice.payment_made': {
      const inv = obj.invoice;
      const customerId = inv?.primary_recipient?.customer_id;
      const devices = customerId ? db.devicesForCustomer(customerId) : [];
      if (!devices.length) return 'not_ours';
      const num = inv.invoice_number ? ` #${inv.invoice_number}` : '';
      const message = event.type === 'invoice.published'
        ? { title: 'New invoice from Nyoni Couture', body: `Invoice${num} is ready to view and pay.` }
        : { title: 'Payment received', body: `Thank you. We've received your payment for invoice${num}.` };
      await notify(devices, 'orders', { ...message, data: inv.public_url ? { link: inv.public_url } : {} });
      return event.type;
    }
    case 'booking.created':
    case 'booking.updated':
      return handleBookingEvent(obj.booking, event.type);
    default:
      return 'ignored';
  }
}

// --- Fittings -------------------------------------------------------------------------------

export const whenText = (iso, tz) => {
  const d = new Date(iso);
  const opts = { timeZone: tz || 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-US', opts).format(d);
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'America/New_York' }).format(d);
  }
};

const CANCELLED = ['CANCELLED_BY_SELLER', 'CANCELLED_BY_CUSTOMER', 'DECLINED', 'NO_SHOW'];

async function tellBooker(bookingId, key, message) {
  const b = db.getBooking(bookingId);
  if (!b || b.notified.includes(key)) return false;
  db.saveBooking(bookingId, { notified: [...b.notified, key] });
  const devices = db.devicesForBooking(b);
  if (!devices.length) return false;
  await notify(devices, 'orders', { ...message, data: { url: '/fittings' } });
  return true;
}

/** Staff changed, confirmed or cancelled a fitting in Square, or booked one for a customer of ours. */
export async function handleBookingEvent(booking, type) {
  if (!booking?.id) return 'ignored';
  let mine = db.getBooking(booking.id);
  if (!mine && type === 'booking.created' && booking.customer_id) {
    // Booked by staff (or on the website) for a customer whose phone we know.
    const devices = db.devicesForCustomer(booking.customer_id);
    if (!devices.length) return 'not_ours';
    const setup = await square.bookingSetup().catch(() => null);
    const seg = booking.appointment_segments?.[0] || {};
    const service = setup?.services.find((x) => x.id === seg.service_variation_id);
    mine = db.saveBooking(booking.id, {
      installId: devices[0].id,
      accountId: devices[0].accountId ?? null,
      customerId: booking.customer_id,
      startAt: booking.start_at,
      locationId: booking.location_id,
      serviceName: service?.name || 'Appointment',
      minutes: seg.duration_minutes || service?.minutes || null,
      staffName: setup?.team?.[seg.team_member_id] || null,
      status: booking.status,
      version: booking.version,
      source: 'square',
    });
    const loc = (await square.locations().catch(() => [])).find((l) => l.id === booking.location_id);
    await tellBooker(booking.id, 'created', { title: 'Fitting booked', body: `${mine.serviceName}, ${whenText(booking.start_at, loc?.timezone)}${loc ? ` at ${loc.name}` : ''}.` });
    return 'booking:created';
  }
  if (!mine) return 'not_ours';
  const loc = (await square.locations().catch(() => [])).find((l) => l.id === (booking.location_id || mine.locationId));
  const moved = booking.start_at && booking.start_at !== mine.startAt;
  const was = mine.status;
  db.saveBooking(booking.id, { status: booking.status, version: booking.version, ...(booking.start_at ? { startAt: booking.start_at } : {}) });
  if (CANCELLED.includes(booking.status) && !CANCELLED.includes(was)) {
    if (booking.status === 'CANCELLED_BY_CUSTOMER' && mine.cancelledInApp) return 'cancelled_in_app';
    return (await tellBooker(booking.id, `cancelled`, { title: 'Fitting cancelled', body: `Your ${mine.serviceName} on ${whenText(mine.startAt, loc?.timezone)} was cancelled. Book another time in the app.` })) ? 'booking:cancelled' : 'already';
  }
  if (moved && !CANCELLED.includes(booking.status)) {
    return (await tellBooker(booking.id, `moved:${booking.start_at}`, { title: 'Fitting moved', body: `Your ${mine.serviceName} is now ${whenText(booking.start_at, loc?.timezone)}${loc ? ` at ${loc.name}` : ''}.` })) ? 'booking:moved' : 'already';
  }
  if (booking.status === 'ACCEPTED' && was === 'PENDING') {
    return (await tellBooker(booking.id, 'accepted', { title: 'Fitting confirmed', body: `See you ${whenText(mine.startAt, loc?.timezone)}${loc ? ` at ${loc.name}` : ''}.` })) ? 'booking:accepted' : 'already';
  }
  return 'ignored';
}

// --- Deposits -------------------------------------------------------------------------------

async function depositPaid(orderId, order, payment) {
  const b = db.getBooking(order.bookingId);
  if (!b) return 'not_ours';
  if (!b.deposit?.paid) db.saveBooking(order.bookingId, { deposit: { ...b.deposit, paid: true, paymentId: payment.id, paidAt: new Date().toISOString() } });
  const loc = (await square.locations().catch(() => [])).find((l) => l.id === b.locationId);
  const at = `${whenText(b.startAt, loc?.timezone)}${loc ? ` at ${loc.name}` : ''}`;
  const sent = await tellOwner(orderId, 'paid', b.deposit?.full
    ? { title: 'Payment received', body: `Your suit is paid in full. Your ${b.serviceName} on ${at} is booked: your tailor checks every measurement there before anything is cut.` }
    : { title: 'Deposit received', body: `Your ${b.serviceName} on ${at} is held. Cancel 24 hours ahead and we refund it.` });
  return sent ? 'deposit:paid' : 'already';
}

/**
 * A time held for a deposit that was never paid is released after the hour, so the slot is
 * free for someone else. Checks Square first, in case the payment event was missed.
 */
export async function expireDeposits(now = Date.now()) {
  const released = [];
  for (const b of db.allBookings()) {
    const d = b.deposit;
    if (!d || d.paid || CANCELLED.includes(b.status) || Date.parse(d.dueBy) > now) continue;
    try {
      const paid = await square.paymentForOrder(d.orderId);
      if (paid?.paymentId) {
        db.saveBooking(b.id, { deposit: { ...d, paid: true, paymentId: paid.paymentId, paidAt: new Date().toISOString() } });
        continue;
      }
      const live = await square.getBooking(b.id);
      const done = await square.cancelBooking(b.id, live.version);
      db.saveBooking(b.id, { status: done.status, version: done.version, cancelledInApp: true });
      await tellBooker(b.id, 'released', {
        title: 'Appointment released',
        body: `We didn't receive the deposit for your ${b.serviceName}, so we released the time. Book again whenever you're ready.`,
      });
      released.push(b.id);
    } catch (e) {
      console.error('deposit expiry failed', e?.message);
    }
  }
  return released;
}

/** Reminders the day before and two hours before. Runs with the catalog refresh. */
export async function remindFittings(now = Date.now()) {
  const sent = [];
  const locs = await square.locations().catch(() => []);
  for (const b of db.allBookings()) {
    if (CANCELLED.includes(b.status) || (b.deposit && !b.deposit.paid)) continue;
    const t = Date.parse(b.startAt);
    const left = t - now;
    if (left <= 0) continue;
    const loc = locs.find((l) => l.id === b.locationId);
    const at = whenText(b.startAt, loc?.timezone);
    if (left <= 2 * 3600e3) {
      if (await tellBooker(b.id, 'soon', { title: 'Your fitting is soon', body: `${b.serviceName} at ${at.split(', ').pop()}${loc ? `, ${loc.name}${loc.address ? `, ${loc.address}` : ''}` : ''}.` })) sent.push(`${b.id}:soon`);
      if (!b.notified.includes('day')) db.saveBooking(b.id, { notified: [...db.getBooking(b.id).notified, 'day'] });
    } else if (left <= 24 * 3600e3) {
      if (await tellBooker(b.id, 'day', { title: 'Fitting tomorrow', body: `${b.serviceName}, ${at}${loc ? ` at ${loc.name}` : ''}. Wear the shoes you'll wear with the suit.` })) sent.push(`${b.id}:day`);
    }
  }
  return sent;
}

/** Orders placed from this phone, with live status from Square. */
export async function ordersForInstall(installId, accountId = null) {
  const mine = db.ordersFor(installId, accountId);
  if (!mine.length) return [];
  let live = [];
  try {
    live = await square.getOrders(mine.map((o) => o.id));
  } catch {
    // Show what we know if Square is unreachable.
  }
  const byId = Object.fromEntries(live.map((o) => [o.id, o]));
  return mine
    .map((o) => {
      const sq = byId[o.id];
      // An unpaid checkout the customer abandoned is not worth listing.
      if (sq?.state === 'DRAFT' && Date.now() - Date.parse(o.createdAt) > 60 * 60 * 1000) return null;
      return {
        id: o.id,
        createdAt: o.createdAt,
        itemName: o.itemName,
        variationName: o.variationName,
        image: o.image || null,
        store: o.delivery ? null : o.locationName,
        delivery: !!o.delivery,
        total: sq?.total_money?.amount > 0 ? sq.total_money.amount : o.price,
        status: statusOf(sq),
        checkoutUrl: sq?.state === 'DRAFT' ? o.checkoutUrl : null,
      };
    })
    .filter(Boolean);
}

// --- Website (WooCommerce) orders --------------------------------------------------------

const WOO_MESSAGES = {
  processing: (n) => ({ title: 'Order confirmed', body: `Thank you. Order #${n} is confirmed and we're preparing it.` }),
  completed: (n) => ({ title: 'Order complete', body: `Order #${n} is complete. Thank you for shopping with Nyoni Couture.` }),
  'on-hold': (n) => ({ title: 'Order on hold', body: `Order #${n} is on hold. We'll be in touch shortly.` }),
  cancelled: (n) => ({ title: 'Order cancelled', body: `Order #${n} was cancelled. Contact us if you have questions.` }),
  refunded: (n) => ({ title: 'Refund issued', body: `Order #${n} has been refunded.` }),
};

/** A website order changed status (forwarded by the WordPress plugin). */
export async function handleWooEvent(e) {
  if (!e || e.type !== 'woo.order' || !e.order_id || typeof e.status !== 'string') return 'ignored';
  const make = WOO_MESSAGES[e.status] || ((n) => ({ title: 'Order update', body: `Order #${n} is now ${e.status.replace(/-/g, ' ')}.` }));
  const account = (e.customer_id && db.accountByWpCustomer(Number(e.customer_id))) || (e.email && db.accountByEmail(e.email));
  if (!account) return 'not_ours';
  if (!db.wooFirstTime(e.order_id, e.status)) return 'already';
  const devices = db.allDevices().filter((d) => d.accountId === account.id);
  if (!devices.length) return 'no_phone';
  await notify(devices, 'orders', { ...make(e.number || e.order_id), data: e.url ? { link: e.url } : {} });
  return `woo:${e.status}`;
}

// --- Back in stock -------------------------------------------------------------------------

/** Tells people who asked when a size they wanted is in stock again. Run after each stock refresh. */
export async function checkBackInStock(shop) {
  const told = [];
  const byVariation = new Map();
  for (const i of shop.items) for (const v of i.variations) byVariation.set(v.id, { item: i, v });
  for (const w of Object.values(db.allWatches())) {
    const hit = byVariation.get(w.variationId);
    if (!hit || !hit.v.available) continue;
    const device = db.getDevice(w.installId);
    db.removeWatch(w.installId, w.variationId);
    if (!device) continue;
    const where = Object.keys(hit.v.stock).map((id) => shop.locations.find((l) => l.id === id)?.name).filter(Boolean);
    await notify([{ id: w.installId, ...device }], 'orders', {
      title: 'Back in stock',
      body: `${hit.item.name} in ${hit.v.name} is back${where.length ? ` at ${where.join(', ')}` : ''}.`,
      data: { url: `/product/${hit.item.id}` },
    });
    told.push(w.variationId);
  }
  return told;
}
