import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fit-'));
Object.assign(process.env, { STATE_FILE: path.join(dir, 'state.json'), SQUARE_ACCESS_TOKEN: 'sq', BRIDGE_SECRET: 'bridge' });

const square = await import('./square.mjs');
const notifyMod = await import('./notify.mjs');
const db = await import('./state.mjs');
const { server } = await import('./index.mjs');

const HOUR = 3600e3;
const slotAt = (() => { const d = new Date(Date.now() + 3 * 864e5); d.setUTCHours(16, 0, 0, 0); return d.toISOString(); })(); // 11 AM in Atlanta
const posted = [];
let bookingsForbidden = false;
let liveBooking = null;
const squareFetch = async (url, opts) => {
  const u = new URL(url);
  const p = u.pathname;
  const body = opts?.body ? JSON.parse(opts.body) : null;
  if (body) posted.push({ p, body });
  const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
  if (p === '/v2/locations') return reply({ locations: [{ id: 'ATL', name: 'Atlanta GA', status: 'ACTIVE', type: 'PHYSICAL', timezone: 'America/New_York', address: { address_line_1: '1 Peachtree St', locality: 'Atlanta' } }, { id: 'CLT', name: 'Charlotte NC', status: 'ACTIVE', type: 'PHYSICAL', timezone: 'America/New_York' }] });
  if (p === '/v2/catalog/list') return reply({ objects: [
    { type: 'CATEGORY', id: 'C', category_data: { name: 'Two Piece' } },
    { type: 'CATEGORY', id: 'T', category_data: { name: 'Neck Tie' } },
    { type: 'ITEM', id: 'SUIT', present_at_all_locations: true, item_data: { name: 'Navy Suit', ecom_visibility: 'VISIBLE', categories: [{ id: 'C' }], variations: [{ id: 'V40', item_variation_data: { name: '40us - 50eu', price_money: { amount: 50000, currency: 'USD' }, track_inventory: true } }] } },
    { type: 'ITEM', id: 'TIE', present_at_all_locations: true, item_data: { name: 'Silk Tie', ecom_visibility: 'VISIBLE', categories: [{ id: 'T' }], variations: [{ id: 'VT', item_variation_data: { name: 'Regular', price_money: { amount: 4000, currency: 'USD' }, track_inventory: true } }] } },
  ] });
  if (p === '/v2/inventory/counts/batch-retrieve') return reply({ counts: [
    { catalog_object_id: 'V40', location_id: 'ATL', quantity: '2' },
    { catalog_object_id: 'VT', location_id: 'ATL', quantity: '1' },
    { catalog_object_id: 'VT', location_id: 'CLT', quantity: '5' },
  ] });
  if (p === '/v2/online-checkout/payment-links') return reply({ payment_link: { id: 'L1', url: 'https://square.link/u/x', order_id: `ORD-${posted.length}` } });
  if (p === '/v2/bookings/business-booking-profile') return reply({ business_booking_profile: { booking_enabled: true, allow_user_cancel: true, business_appointment_settings: { cancellation_policy_text: 'Please give 24 hours notice.' } } });
  if (p === '/v2/bookings/location-booking-profiles') return reply({ location_booking_profiles: [{ location_id: 'ATL', online_booking_enabled: true, booking_site_url: 'https://book.example/atl' }, { location_id: 'CLT', online_booking_enabled: false }] });
  if (p === '/v2/bookings/team-member-booking-profiles') return reply({ team_member_booking_profiles: [{ team_member_id: 'TM1', display_name: 'Ama', is_bookable: true }] });
  if (p === '/v2/catalog/search-catalog-items') return reply({ items: [{ id: 'SVC', present_at_all_locations: true, item_data: { name: 'Measurements', variations: [{ id: 'SV1', version: 7, item_variation_data: { name: 'Regular', service_duration: 1800000, available_for_booking: true, team_member_ids: ['TM1'] } }] } },
    { id: 'SVCD', present_at_all_locations: true, item_data: { name: 'Bespoke Suit', description_plaintext: 'A $150 deposit holds your time.', variations: [{ id: 'SVD', version: 3, item_variation_data: { name: 'Regular', service_duration: 3600000, available_for_booking: true, team_member_ids: ['TM1'], price_money: { amount: 15000 } } }] } }] });
  if (p === '/v2/bookings/availability/search') return reply({ availabilities: [
    { start_at: slotAt, location_id: 'ATL', appointment_segments: [{ duration_minutes: 30, service_variation_id: 'SV1', service_variation_version: 7, team_member_id: 'TM1' }] },
  ] });
  if (p === '/v2/customers/search') return reply({ customers: [] });
  if (p === '/v2/customers') return reply({ customer: { id: 'CUST1' } });
  if (p === '/v2/bookings' && body) {
    if (bookingsForbidden) return reply({ errors: [{ code: 'FORBIDDEN' }] }, 403);
    if (body.booking.start_at !== slotAt) return reply({ errors: [{ code: 'BAD_REQUEST', detail: 'not available' }] }, 400);
    liveBooking = { id: 'BK1', version: 0, status: 'ACCEPTED', start_at: body.booking.start_at, location_id: body.booking.location_id, appointment_segments: body.booking.appointment_segments };
    return reply({ booking: liveBooking });
  }
  if (p === '/v2/bookings/BK1/cancel') return reply({ booking: (liveBooking = { ...liveBooking, status: 'CANCELLED_BY_CUSTOMER', version: liveBooking.version + 1 }) });
  if (p === '/v2/bookings/BK1') return reply({ booking: liveBooking });
  return reply({}, 404);
};
square.useFetch(squareFetch);
const pushed = [];
notifyMod.usePush(async (m) => (pushed.push(...m), { sent: m.length, failed: 0 }));

await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, p, body, headers = {}) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
test.after(() => server.close());
const ME = '11111111-0000-4000-8000-000000000000';
await call('POST', '/v1/devices', { installId: ME, token: 'ExponentPushToken[me-xxxxxxxxxxxx]', platform: 'ios', prefs: { orders: true, offers: false, reminders: true } });

test('a bag of items checks out as one Square order from a store that has everything', async () => {
  posted.length = 0;
  const r = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: false, locationId: 'ATL', lines: [{ variationId: 'V40', quantity: 1 }, { variationId: 'VT', quantity: 1 }, { variationId: 'VT', quantity: 1 }] });
  assert.equal(r.status, 409, 'two ties but Atlanta has one');
  assert.deepEqual(r.body.variationIds, ['VT']);
  const ok = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: false, locationId: 'ATL', lines: [{ variationId: 'V40', quantity: 1 }, { variationId: 'VT', quantity: 1 }] });
  assert.equal(ok.body.ok, true);
  const link = posted.find((x) => x.p === '/v2/online-checkout/payment-links').body;
  assert.deepEqual(link.order.line_items, [{ catalog_object_id: 'V40', quantity: '1' }, { catalog_object_id: 'VT', quantity: '1' }]);
  const order = db.getOrder(ok.body.orderId);
  assert.equal(order.itemName, 'Navy Suit and 1 more');
  assert.equal(order.price, 54000);
  assert.deepEqual(order.categories, ['Two Piece', 'Neck Tie']);
  const clt = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: false, locationId: 'CLT', lines: [{ variationId: 'V40' }, { variationId: 'VT' }] });
  assert.equal(clt.status, 409);
  assert.deepEqual(clt.body.variationIds, ['V40']);
  const ship = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: true, lines: [{ variationId: 'V40' }, { variationId: 'VT' }] });
  assert.equal(ship.body.ok, true, 'Atlanta can ship both');
  assert.equal(db.getOrder(ship.body.orderId).locationId, 'ATL');
  posted.length = 0;
  const split = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: true, lines: [{ variationId: 'V40' }, { variationId: 'VT', quantity: 3 }] });
  assert.equal(split.body.ok, true, 'delivery works when pieces are in different stores');
  assert.equal(db.getOrder(split.body.orderId).locationId, 'CLT', 'the store with the most of the bag');
  assert.match(posted.find((x) => x.p === '/v2/online-checkout/payment-links').body.payment_note, /Navy Suit \(40us - 50eu\) is at Atlanta GA/);
  const none = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: true, lines: [{ variationId: 'V40', quantity: 3 }] });
  assert.deepEqual([none.status, none.body.variationIds], [409, ['V40']], 'only 2 suits anywhere');
  const single = await call('POST', '/v1/shop/checkout', { installId: ME, delivery: false, locationId: 'CLT', variationId: 'VT' });
  assert.equal(single.body.ok, true, 'one item still works the old way');
});

test('fitting options list bookable services at stores with online booking', async () => {
  const r = await call('GET', '/v1/bookings/options');
  assert.equal(r.body.enabled, true);
  assert.deepEqual(r.body.services.map((x) => [x.id, x.name, x.minutes, x.stores, x.deposit]), [['SV1', 'Measurements', 30, ['ATL'], false], ['SVD', 'Bespoke Suit', 60, ['ATL'], true]]);
  assert.deepEqual(r.body.stores.map((x) => x.name), ['Atlanta GA']);
  assert.equal(r.body.cancellationPolicy, 'Please give 24 hours notice.');
  const a = await call('POST', '/v1/bookings/availability', { serviceId: 'SV1', locationId: 'ATL' });
  assert.deepEqual(a.body.slots, [{ startAt: slotAt, teamMemberId: 'TM1', staffName: 'Ama' }]);
  assert.equal((await call('POST', '/v1/bookings/availability', { serviceId: 'SV1', locationId: 'CLT' })).status, 404);
});

test('booking a fitting makes a Square customer and booking, then shows in My fittings', async () => {
  assert.equal((await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SV1', locationId: 'ATL', startAt: slotAt })).body.reason, 'need_contact');
  const taken = await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SV1', locationId: 'ATL', startAt: new Date(Date.parse(slotAt) + HOUR).toISOString(), teamMemberId: 'TM1', givenName: 'Kofi', email: 'kofi@example.com' });
  assert.equal(taken.body.reason, 'slot_taken');
  posted.length = 0;
  const r = await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SV1', locationId: 'ATL', startAt: slotAt, teamMemberId: 'TM1', givenName: 'Kofi', familyName: 'Mensah', email: 'Kofi@Example.com', phone: '+1 (404) 555-0100', note: 'Wedding in June' });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.booking.staffName, 'Ama');
  assert.equal(r.body.booking.store.name, 'Atlanta GA');
  const cust = posted.find((x) => x.p === '/v2/customers').body;
  assert.equal(cust.email_address, 'kofi@example.com');
  assert.equal(cust.phone_number, '+14045550100');
  const bk = posted.find((x) => x.p === '/v2/bookings').body.booking;
  assert.equal(bk.customer_id, 'CUST1');
  assert.match(bk.customer_note, /Wedding in June/);
  assert.deepEqual(bk.appointment_segments, [{ duration_minutes: 30, service_variation_id: 'SV1', service_variation_version: 7, team_member_id: 'TM1' }]);
  assert.equal((await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SV1', locationId: 'ATL', startAt: slotAt, teamMemberId: 'NOBODY', givenName: 'Kofi', email: 'kofi@example.com' })).status, 400, 'only real staff');
  assert.ok(db.getDevice(ME).customerIds.includes('CUST1'));
  const mine = await call('GET', '/v1/bookings', null, { 'x-install-id': ME });
  assert.equal(mine.body.bookings.length, 1);
  assert.equal(mine.body.bookings[0].status, 'confirmed');
  assert.equal(mine.body.bookings[0].canCancel, true);
});

test('staff changes in Square reach the phone, once each', async () => {
  pushed.length = 0;
  const send = async (event) => {
    const raw = JSON.stringify(event);
    const sig = crypto.createHmac('sha256', 'bridge').update(raw).digest('base64');
    return (await fetch(base + '/v1/square/events', { method: 'POST', headers: { 'x-nyoni-signature': sig }, body: raw })).json();
  };
  const moved = new Date(Date.parse(slotAt) + 2 * HOUR).toISOString();
  liveBooking = { ...liveBooking, start_at: moved, version: 1 };
  assert.equal((await send({ event_id: 'e1', type: 'booking.updated', data: { object: { booking: liveBooking } } })).result, 'booking:moved');
  assert.equal((await send({ event_id: 'e2', type: 'booking.updated', data: { object: { booking: liveBooking } } })).result, 'ignored');
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].title, 'Fitting moved');
  assert.deepEqual(pushed[0].data, { url: '/fittings' });
  // A booking staff made for this customer in Square shows up too.
  assert.equal((await send({ event_id: 'e3', type: 'booking.created', data: { object: { booking: { id: 'BK2', version: 0, status: 'ACCEPTED', customer_id: 'CUST1', location_id: 'ATL', start_at: moved, appointment_segments: [{ service_variation_id: 'SV1', team_member_id: 'TM1', duration_minutes: 30 }] } } } })).result, 'booking:created');
  assert.equal(pushed.at(-1).title, 'Fitting booked');
  assert.equal(db.getBooking('BK2').serviceName, 'Measurements');
  assert.equal((await send({ event_id: 'e4', type: 'booking.created', data: { object: { booking: { id: 'BK3', customer_id: 'SOMEONE' } } } })).result, 'not_ours');
});

test('reminders go the day before and two hours before', async () => {
  pushed.length = 0;
  const t = Date.parse(db.getBooking('BK1').startAt);
  const bk1 = async (now) => (await notifyMod.remindFittings(now)).filter((x) => x.startsWith('BK1'));
  assert.deepEqual(await bk1(t - 30 * HOUR), []);
  assert.deepEqual(await bk1(t - 20 * HOUR), ['BK1:day']);
  assert.deepEqual(await bk1(t - 19 * HOUR), []);
  assert.deepEqual(await bk1(t - 1 * HOUR), ['BK1:soon']);
  assert.ok(pushed.some((m) => m.title === 'Fitting tomorrow' && /^Measurements, .* at Atlanta GA\./.test(m.body)));
  assert.ok(pushed.some((m) => m.title === 'Your fitting is soon' && /Atlanta GA, 1 Peachtree St/.test(m.body)));
});

test('cancelling in the app cancels in Square, without a second notification', async () => {
  assert.equal((await call('POST', '/v1/bookings/cancel', { installId: '22222222-0000-4000-8000-000000000000', bookingId: 'BK1' })).status, 404, 'only the booker');
  assert.equal((await call('POST', '/v1/bookings/cancel', { installId: ME, bookingId: 'BK1' })).body.ok, true);
  assert.ok(posted.some((x) => x.p === '/v2/bookings/BK1/cancel' && x.body.booking_version === 1));
  pushed.length = 0;
  await notifyMod.handleBookingEvent(liveBooking, 'booking.updated');
  assert.equal(pushed.length, 0);
  const mine = await call('GET', '/v1/bookings', null, { 'x-install-id': ME });
  assert.equal(mine.body.bookings.find((b) => b.id === 'BK1').status, 'cancelled');
});

test('if Square refuses API bookings, the app is sent to the booking page', async () => {
  bookingsForbidden = true;
  const r = await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SV1', locationId: 'ATL', startAt: slotAt, teamMemberId: 'TM1', givenName: 'Kofi', email: 'kofi@example.com' });
  assert.equal(r.body.reason, 'book_online');
  assert.equal(r.body.bookingSite, 'https://book.example/atl');
  bookingsForbidden = false;
});

test('the inbox keeps what was sent to this phone, newest first', async () => {
  const r = await call('GET', '/v1/inbox', null, { 'x-install-id': ME });
  assert.ok(r.body.messages.length >= 4);
  assert.equal(r.body.messages[0].title, 'Your fitting is soon');
  assert.equal(r.body.messages[0].url, '/fittings');
  await call('DELETE', '/v1/devices', null, { 'x-install-id': ME });
  assert.deepEqual((await call('GET', '/v1/inbox', null, { 'x-install-id': ME })).body.messages, []);
  assert.equal(db.bookingsFor(ME).length, 0);
});

test('services that take a deposit are sent to the Square booking page', async () => {
  const r = await call('POST', '/v1/bookings', { installId: ME, serviceId: 'SVD', locationId: 'ATL', startAt: slotAt, teamMemberId: 'TM1', givenName: 'Kofi', email: 'kofi@example.com' });
  assert.deepEqual([r.body.reason, r.body.bookingSite], ['book_online', 'https://book.example/atl']);
  const o = await call('GET', '/v1/bookings/options');
  assert.equal(o.body.services.find((x) => x.id === 'SVD').deposit, true);
});

test('times outside store hours are never offered', () => {
  const loc = { timezone: 'America/New_York', hours: [{ day: 'SAT', start: '11:00:00', end: '19:00:00' }] };
  assert.equal(square.withinHours(loc, '2026-12-05T16:00:00Z', 30), true, '11:00 Saturday');
  assert.equal(square.withinHours(loc, '2026-12-05T08:00:00Z', 30), false, '3 AM');
  assert.equal(square.withinHours(loc, '2026-12-05T23:45:00Z', 30), false, 'runs past closing');
  assert.equal(square.withinHours(loc, '2026-12-06T16:00:00Z', 30), false, 'closed Sundays');
  assert.equal(square.withinHours({ timezone: 'America/New_York', hours: [] }, '2026-12-05T16:00:00Z', 30), true, 'no hours set');
  assert.equal(square.withinHours({ timezone: 'America/New_York', hours: [] }, '2026-12-05T08:00:00Z', 30), false, 'never at 3 AM');
  const typo = { timezone: 'America/New_York', hours: [{ day: 'SUN', start: '00:00:00', end: '19:00:00' }] };
  assert.equal(square.withinHours(typo, '2026-12-06T07:00:00Z', 30), false, 'Sunday 2 AM with 12 AM opening');
  assert.equal(square.withinHours(typo, '2026-12-06T18:00:00Z', 30), true, 'Sunday 1 PM');
});
