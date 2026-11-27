// Small persistent store for push devices and app orders: one JSON file on the Railway
// volume, held in memory and written atomically after changes. Enough for thousands of
// phones; move to a database if it ever gets bigger than that.
import fs from 'node:fs';
import path from 'node:path';

const FILE = () => process.env.STATE_FILE || '/data/app-state.json';
const EMPTY = () => ({ devices: {}, orders: {}, seenEvents: [] });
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

/** Forget a phone and everything linked to it. */
export function removeDevice(id) {
  delete state.devices[id];
  for (const [oid, o] of Object.entries(state.orders)) if (o.installId === id) delete state.orders[oid];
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

export const devicesForCustomer = (customerId) => allDevices().filter((d) => d.customerIds?.includes(customerId));

export function addOrder(orderId, fields) {
  state.orders[orderId] = { notified: [], createdAt: new Date().toISOString(), ...fields };
  persist();
}

export const getOrder = (orderId) => state.orders[orderId] ?? null;
export const ordersFor = (installId) =>
  Object.entries(state.orders)
    .filter(([, o]) => o.installId === installId)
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
