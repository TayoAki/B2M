// Small persistent store for push devices and app orders: one JSON file on the Railway
// volume, held in memory and written atomically after changes. Enough for thousands of
// phones; move to a database if it ever gets bigger than that.
import fs from 'node:fs';
import path from 'node:path';

const FILE = () => process.env.STATE_FILE || '/data/app-state.json';
const EMPTY = () => ({ devices: {}, orders: {}, seenEvents: [], accounts: {}, identities: {}, sessions: {}, segments: {}, campaigns: {}, watches: {}, wooOrders: {}, bookings: {}, inbox: {} });
let state = load();
let timer = null;

function load() {
  try {
    return { ...EMPTY(), ...JSON.parse(fs.readFileSync(FILE(), 'utf8')) };
  } catch {
    return EMPTY();
  }
}

function persist() {
  clearTimeout(timer);
  timer = setTimeout(flush, 150);
  timer.unref?.();
}

export function flush() {
  clearTimeout(timer);
  try {
    fs.mkdirSync(path.dirname(FILE()), { recursive: true });
    const tmp = `${FILE()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, FILE());
  } catch (e) {
    console.error('state save failed', e?.code);
  }
}

/** For tests: start again from whatever is in STATE_FILE (or empty). */
export function reload() {
  state = load();
}

export const getDevice = (id) => state.devices[id] ?? null;
export const allDevices = () => Object.entries(state.devices).map(([id, d]) => ({ id, ...d }));

export function upsertDevice(id, fields) {
  const now = new Date().toISOString();
  state.devices[id] = { customerIds: [], createdAt: now, ...state.devices[id], ...fields, updatedAt: now };
  persist();
  return state.devices[id];
}

/** Design sheet links to delete along with a phone's or account's bookings. */
export const sheetTokensFor = ({ installId, accountId }) =>
  Object.values(state.bookings).filter((b) => b.sheetToken && ((installId && b.installId === installId) || (accountId && b.accountId === accountId))).map((b) => b.sheetToken);

/** Forget a phone and everything linked to it. */
export function removeDevice(id) {
  delete state.devices[id];
  for (const [oid, o] of Object.entries(state.orders)) if (o.installId === id) delete state.orders[oid];
  for (const [k, w] of Object.entries(state.watches)) if (w.installId === id) delete state.watches[k];
  for (const c of Object.values(state.campaigns)) c.opened = c.opened.filter((x) => x !== id);
  for (const [bid, b] of Object.entries(state.bookings)) if (b.installId === id) delete state.bookings[bid];
  delete state.inbox[id];
  persist();
}

/** A phone's push token stopped working (app deleted or notifications turned off). */
export function dropToken(token) {
  for (const d of Object.values(state.devices)) if (d.token === token) d.token = null;
  persist();
}

export function linkCustomer(installId, customerId) {
  const d = state.devices[installId];
  if (!d || !customerId || d.customerIds.includes(customerId)) return;
  d.customerIds.push(customerId);
  persist();
}

/** Phones to tell about something for this Square customer: linked by a purchase, or by a signed-in account. */
export const devicesForCustomer = (customerId) =>
  allDevices().filter((d) => d.customerIds?.includes(customerId) || state.accounts[d.accountId]?.squareCustomerIds?.includes(customerId));

export function addOrder(orderId, fields) {
  state.orders[orderId] = { notified: [], createdAt: new Date().toISOString(), ...fields };
  persist();
}

export const getOrder = (orderId) => state.orders[orderId] ?? null;
/** Orders placed from this phone, plus any placed while signed in to this account on other phones. */
export const ordersFor = (installId, accountId = null) =>
  Object.entries(state.orders)
    .filter(([, o]) => o.installId === installId || (accountId && o.accountId === accountId))
    .map(([id, o]) => ({ id, ...o }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

/** Records that a kind of update was sent for an order. Returns false if it already was. */
export function markNotified(orderId, kind) {
  const o = state.orders[orderId];
  if (!o || o.notified.includes(kind)) return false;
  o.notified.push(kind);
  persist();
  return true;
}

/** Square retries webhooks; this returns false for an event id already handled. */
export function firstTime(eventId) {
  if (!eventId) return true;
  if (state.seenEvents.includes(eventId)) return false;
  state.seenEvents.push(eventId);
  if (state.seenEvents.length > 5000) state.seenEvents = state.seenEvents.slice(-4000);
  persist();
  return true;
}

// --- Accounts -------------------------------------------------------------------------------
// An account is one customer, linked to their WordPress (WooCommerce) customer and any Square
// customers with the same email. Identities are the ways they can sign in (email code, Apple).

export const getAccount = (id) => (id && state.accounts[id]) || null;
export const accountByEmail = (email) => Object.values(state.accounts).find((a) => a.email === String(email || '').toLowerCase()) || null;
export const accountByWpCustomer = (wpCustomerId) => Object.values(state.accounts).find((a) => a.wpCustomerId === wpCustomerId) || null;
export const accountByIdentity = (identity) => getAccount(state.identities[identity]);

export function saveAccount(id, fields) {
  state.accounts[id] = { squareCustomerIds: [], createdAt: new Date().toISOString(), ...state.accounts[id], ...fields, id };
  persist();
  return state.accounts[id];
}

export function addIdentity(identity, accountId) {
  state.identities[identity] = accountId;
  persist();
}

/** Sessions are stored by the hash of their token, so a copy of this file cannot sign anyone in. */
export function addSession(hash, accountId) {
  state.sessions[hash] = { accountId, createdAt: new Date().toISOString() };
  persist();
}
export const sessionAccount = (hash) => getAccount(state.sessions[hash]?.accountId);
export function removeSession(hash) {
  delete state.sessions[hash];
  persist();
}

/** Links a phone to an account, creating the phone's record if it has not registered yet. */
export function linkDeviceToAccount(installId, accountId) {
  if (!state.devices[installId]) {
    upsertDevice(installId, { token: null, prefs: { reminders: false, orders: false, offers: false }, accountId });
    return;
  }
  state.devices[installId].accountId = accountId;
  persist();
}

/** Removes an account, its sign-in methods and sessions, and unlinks its phones and orders. */
export function removeAccount(accountId) {
  delete state.accounts[accountId];
  for (const [k, v] of Object.entries(state.identities)) if (v === accountId) delete state.identities[k];
  for (const [k, v] of Object.entries(state.sessions)) if (v.accountId === accountId) delete state.sessions[k];
  for (const d of Object.values(state.devices)) if (d.accountId === accountId) delete d.accountId;
  for (const o of Object.values(state.orders)) if (o.accountId === accountId) delete o.accountId;
  for (const b of Object.values(state.bookings)) if (b.accountId === accountId) delete b.accountId;
  persist();
}

// --- Segments, campaigns and stock alerts ---------------------------------------------------

export const allOrders = () => Object.entries(state.orders).map(([id, o]) => ({ id, ...o }));

export const listSegments = () => Object.values(state.segments).sort((a, b) => (a.name < b.name ? -1 : 1));
export function saveSegment(seg) {
  state.segments[seg.id] = seg;
  persist();
  return seg;
}
export function removeSegment(id) {
  delete state.segments[id];
  persist();
}

export function saveCampaign(c) {
  state.campaigns[c.id] = { opened: [], ...state.campaigns[c.id], ...c };
  persist();
  return state.campaigns[c.id];
}
export const getCampaign = (id) => state.campaigns[id] ?? null;
export const listCampaigns = () =>
  Object.values(state.campaigns)
    .map(({ opened, ...c }) => ({ ...c, opens: opened.length }))
    .sort((a, b) => (a.sentAt < b.sentAt ? 1 : -1));
/** Counts each phone's first tap on a campaign. */
export function markOpened(campaignId, installId) {
  const c = state.campaigns[campaignId];
  if (!c || c.opened.includes(installId)) return false;
  c.opened.push(installId);
  persist();
  return true;
}

/** "Tell me when it's back": one entry per phone per variation. */
export function addWatch(installId, variationId, info) {
  state.watches[`${installId}|${variationId}`] = { installId, variationId, ...info, createdAt: new Date().toISOString() };
  persist();
}
export function removeWatch(installId, variationId) {
  delete state.watches[`${installId}|${variationId}`];
  persist();
}
export const allWatches = () => Object.values(state.watches);
export const watchesFor = (installId) => Object.values(state.watches).filter((w) => w.installId === installId);
export const watchersOf = (variationId) => Object.values(state.watches).filter((w) => w.variationId === variationId);

/** Website (WooCommerce) orders already told about, per status, so repeats are not sent. */
export function wooFirstTime(orderId, status) {
  const k = String(orderId);
  const seen = (state.wooOrders[k] ??= []);
  if (seen.includes(status)) return false;
  seen.push(status);
  persist();
  return true;
}

// --- Fittings and the notifications inbox ---------------------------------------------------

export function saveBooking(id, fields) {
  state.bookings[id] = { notified: [], createdAt: new Date().toISOString(), ...state.bookings[id], ...fields };
  persist();
  return state.bookings[id];
}
export const getBooking = (id) => state.bookings[id] ?? null;
export const allBookings = () => Object.entries(state.bookings).map(([id, b]) => ({ id, ...b }));
/** The phone that booked, plus any phone signed in to the same account. */
export const devicesForBooking = (b) => allDevices().filter((d) => d.id === b.installId || (b.accountId && d.accountId === b.accountId));
export const bookingsFor = (installId, accountId = null) =>
  Object.entries(state.bookings)
    .filter(([, b]) => b.installId === installId || (accountId && b.accountId === accountId))
    .map(([id, b]) => ({ id, ...b }))
    .sort((a, b) => (a.startAt < b.startAt ? -1 : 1));

const INBOX_MAX = 50;
/** Keeps a copy of what was sent to a phone, newest first, for the in-app inbox. */
export function addToInbox(installId, { title, body, url, kind }) {
  if (!installId) return;
  const list = state.inbox[installId] || [];
  list.unshift({ id: Math.random().toString(36).slice(2, 10), at: new Date().toISOString(), title, body, url: url || null, kind });
  state.inbox[installId] = list.slice(0, INBOX_MAX);
  persist();
}
export const inboxFor = (installId) => state.inbox[installId] || [];
