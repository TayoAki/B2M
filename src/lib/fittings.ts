// Fittings booked in Square Appointments, and the inbox of notifications sent to this phone.
import { authHeaders } from './account';
import { config } from './config';

export type FittingStore = { id: string; name: string; address: string; timezone: string; bookingSite: string | null };
export type FittingService = { id: string; name: string; description: string; minutes: number; price: number | null; deposit: boolean; stores: string[] };
export type FittingOptions = { enabled: boolean; services: FittingService[]; stores: FittingStore[]; allowCancel: boolean; cancellationPolicy: string | null };
export type Slot = { startAt: string; teamMemberId: string | null; staffName: string | null };
export type Fitting = {
  id: string;
  startAt: string;
  minutes: number | null;
  serviceName: string;
  staffName: string | null;
  store: { id: string; name: string; address: string; timezone: string } | null;
  status: 'confirmed' | 'pending' | 'cancelled';
  canCancel: boolean;
};
export type InboxMessage = { id: string; at: string; title: string; body: string; url: string | null; kind: string };

async function get<T>(path: string, headers: Record<string, string> = {}): Promise<T | null> {
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}${path}`, { headers: { ...headers, ...(await authHeaders()) } });
    const data = await res.json();
    return res.ok && data.ok ? data : null;
  } catch {
    return null;
  }
}

async function post(path: string, body: unknown): Promise<{ status: number; data: any }> {
  if (!config.apiUrl) return { status: 0, data: null };
  try {
    const res = await fetch(`${config.apiUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

let optionsCache: { at: number; data: FittingOptions } | null = null;
export async function loadFittingOptions(): Promise<FittingOptions | null> {
  if (optionsCache && Date.now() - optionsCache.at < 10 * 60e3) return optionsCache.data;
  const d = await get<FittingOptions>('/v1/bookings/options');
  if (d) optionsCache = { at: Date.now(), data: d };
  return d;
}

export async function loadSlots(serviceId: string, locationId: string): Promise<Slot[] | null> {
  const r = await post('/v1/bookings/availability', { serviceId, locationId });
  return r.data?.ok ? r.data.slots : null;
}

export type BookResult =
  | { ok: true; fitting: Fitting }
  | { ok: false; reason: 'slot_taken' | 'need_contact' | 'book_online' | 'failed'; bookingSite?: string | null };

export async function bookFitting(body: {
  installId: string;
  serviceId: string;
  locationId: string;
  startAt: string;
  teamMemberId: string | null;
  givenName: string;
  familyName: string;
  email: string;
  phone: string;
  note: string;
}): Promise<BookResult> {
  const r = await post('/v1/bookings', body);
  if (r.data?.ok) return { ok: true, fitting: r.data.booking };
  const reason = r.data?.reason;
  return { ok: false, reason: ['slot_taken', 'need_contact', 'book_online'].includes(reason) ? reason : 'failed', bookingSite: r.data?.bookingSite };
}

export const loadFittings = async (installId: string) => (await get<{ bookings: Fitting[] }>('/v1/bookings', { 'x-install-id': installId }))?.bookings ?? null;

export async function cancelFitting(installId: string, bookingId: string) {
  const r = await post('/v1/bookings/cancel', { installId, bookingId });
  return r.data?.ok ? 'ok' : r.data?.reason === 'call_store' ? 'call_store' : 'failed';
}

export const loadInbox = async (installId: string) => (await get<{ messages: InboxMessage[] }>('/v1/inbox', { 'x-install-id': installId }))?.messages ?? null;

/** "Sat, Dec 6 · 2:30 PM" in the store's own time zone. */
export function fittingTime(iso: string, timezone?: string) {
  const d = new Date(iso);
  const tz = timezone || undefined;
  try {
    const day = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(d);
    const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(d);
    return { day, time, both: `${day} · ${time}` };
  } catch {
    return { day: d.toDateString(), time: d.toLocaleTimeString(), both: d.toLocaleString() };
  }
}

/** Groups slots by day in the store's time zone, e.g. { key: '2026-12-06', label: 'Sat, Dec 6', slots }. */
export function slotsByDay(slots: Slot[], timezone?: string) {
  const days: { key: string; label: string; weekday: string; date: string; slots: Slot[] }[] = [];
  for (const sl of slots) {
    const d = new Date(sl.startAt);
    let key: string;
    try {
      key = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch {
      key = d.toISOString().slice(0, 10);
    }
    let day = days.find((x) => x.key === key);
    if (!day) {
      const f = (o: Intl.DateTimeFormatOptions) => {
        try {
          return new Intl.DateTimeFormat('en-US', { timeZone: timezone, ...o }).format(d);
        } catch {
          return new Intl.DateTimeFormat('en-US', o).format(d);
        }
      };
      day = { key, label: f({ weekday: 'short', month: 'short', day: 'numeric' }), weekday: f({ weekday: 'short' }), date: f({ day: 'numeric' }), slots: [] };
      days.push(day);
    }
    day.slots.push(sl);
  }
  return days;
}
