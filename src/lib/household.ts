import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from 'expo-crypto';
import { Platform } from 'react-native';
import { API_BASE } from '../config';
import type { Household, HouseholdEvent } from './householdData';

const base = Platform.OS === 'web' ? '' : API_BASE;

// --- bytes, hex, base64 and UTF-8, written out so they behave the same on every engine ---
const HEX = '0123456789abcdef';
export const toHex = (b: Uint8Array) => Array.from(b, (x) => HEX[x >> 4] + HEX[x & 15]).join('');
const fromHex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64Url(b: Uint8Array) {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '') + (i + 2 < b.length ? B64[n & 63] : '');
  }
  return out;
}
function fromB64Url(s: string) {
  const clean = s.replace(/\+/g, '-').replace(/\//g, '_').replace(/[^A-Za-z0-9_-]/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((j) => B64.indexOf(clean[i + j] ?? 'A'));
    const v = (n[0] << 18) | (n[1] << 12) | (n[2] << 6) | n[3];
    bytes.push((v >> 16) & 255);
    if (i + 2 < clean.length) bytes.push((v >> 8) & 255);
    if (i + 3 < clean.length) bytes.push(v & 255);
  }
  return new Uint8Array(bytes);
}
function utf8(s: string) {
  const out: number[] = [];
  for (const ch of s) {
    let c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      c = Math.min(c, 0x10ffff);
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return new Uint8Array(out);
}
function fromUtf8(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const x = b[i];
    let c: number;
    let n: number;
    if (x < 0x80) {
      c = x;
      n = 1;
    } else if (x < 0xe0) {
      c = ((x & 31) << 6) | (b[i + 1] & 63);
      n = 2;
    } else if (x < 0xf0) {
      c = ((x & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63);
      n = 3;
    } else {
      c = ((x & 7) << 18) | ((b[i + 1] & 63) << 12) | ((b[i + 2] & 63) << 6) | (b[i + 3] & 63);
      n = 4;
    }
    s += String.fromCodePoint(c);
    i += n;
  }
  return s;
}

export const newId = () => toHex(getRandomBytes(16));

/** The shared budget was deleted, from this phone or the other one. */
export class HouseholdGone extends Error {
  constructor() {
    super('This shared budget was deleted.');
    this.name = 'HouseholdGone';
  }
}

/** Delete the shared budget from the server for both phones. */
export async function deleteHousehold(h: Household) {
  try {
    await call<{ deleted: boolean }>('', h, { method: 'DELETE' });
  } catch (e) {
    if (!(e instanceof HouseholdGone)) throw e;
  }
}

/** A link that opens Together with the code filled in: the app if it is installed, the web app otherwise. */
export const inviteLinks = (h: Household) => ({
  app: `leftover://together?code=${inviteCode(h)}`,
  web: `${API_BASE}/together?code=${inviteCode(h)}`,
});

const keys = new Map<string, Promise<AESEncryptionKey>>();
const keyFor = (hex: string) => {
  if (!keys.has(hex)) keys.set(hex, AESEncryptionKey.import(hex, 'hex') as Promise<AESEncryptionKey>);
  return keys.get(hex)!;
};
/** Write permission comes from the key, so only phones with the invite code can add to the list. */
const tokenFor = (keyHex: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, `leftover-household-write:${keyHex}`);

async function seal(e: HouseholdEvent, keyHex: string) {
  const sealed = await aesEncryptAsync(utf8(JSON.stringify(e)), await keyFor(keyHex));
  return (await sealed.combined('base64')) as string;
}
async function open(data: string, keyHex: string): Promise<HouseholdEvent | null> {
  try {
    const bytes = (await aesDecryptAsync(AESSealedData.fromCombined(data), await keyFor(keyHex))) as Uint8Array;
    return JSON.parse(fromUtf8(bytes)) as HouseholdEvent;
  } catch {
    return null; // not ours, or damaged: skip it
  }
}

/** The invite: household id and key together. Anyone with it can read and add to the shared budget. */
export const inviteCode = (h: Household) => toB64Url(new Uint8Array([...fromHex(h.id), ...fromHex(h.keyHex)]));

export function parseInvite(code: string): { id: string; keyHex: string } | null {
  const trimmed = code.trim().replace(/^.*code=/, '').replace(/[&#].*$/, '');
  const b = fromB64Url(trimmed);
  if (b.length !== 48) return null;
  return { id: toHex(b.slice(0, 16)), keyHex: toHex(b.slice(16)) };
}

const event = (h: Pick<Household, 'me'>, body: Omit<HouseholdEvent, 'eid' | 'at' | 'by'>): HouseholdEvent =>
  ({ ...body, eid: newId(), at: new Date().getTime(), by: h.me }) as HouseholdEvent;

/** Start a new shared budget. */
export async function createHousehold(name: string): Promise<Household> {
  const key = await AESEncryptionKey.generate();
  const keyHex = (await key.encoded('hex')) as string;
  return startWith(newId(), keyHex, name);
}

/** Join your partner's shared budget with their invite code. */
export async function joinHousehold(code: string, name: string): Promise<Household> {
  const parsed = parseInvite(code);
  if (!parsed) throw new Error('That code is not complete. Copy the whole code again.');
  return startWith(parsed.id, parsed.keyHex, name);
}

async function startWith(id: string, keyHex: string, name: string): Promise<Household> {
  const me = newId();
  const h: Household = { id, keyHex, token: await tokenFor(keyHex), me, seq: 0, events: [], pending: [], syncedAt: null, error: null, joinedAt: new Date().getTime() };
  return { ...h, pending: [event(h, { k: 'member', name: name.trim() || 'Me' } as never)] };
}

/** Add a change made on this phone; it is sent on the next sync. */
export const addEvent = (h: Household, body: Omit<HouseholdEvent, 'eid' | 'at' | 'by'>): Household => ({ ...h, pending: [...h.pending, event(h, body)] });

async function call<T>(path: string, h: Household, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${base}/api/h/${h.id}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-token': h.token, ...(init?.headers ?? {}) },
    });
    if (res.status === 403) throw new Error('This phone is no longer allowed to sync. Join again with the invite code.');
    if (res.status === 410) throw new HouseholdGone();
    if (!res.ok) throw new Error('Could not sync right now.');
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Sync took too long. Check your connection.');
    throw e instanceof Error && e.message ? e : new Error('Could not sync right now.');
  } finally {
    clearTimeout(t);
  }
}

/**
 * Send what is waiting, then fetch anything new. Returns what changed, to be merged into the
 * latest state, since more changes can be made on this phone while a sync is in flight.
 */
export async function syncHousehold(h: Household): Promise<{ sent: string[]; received: HouseholdEvent[]; seq: number }> {
  const sending = h.pending.slice(0, 50);
  if (sending.length) {
    const items = await Promise.all(sending.map((e) => seal(e, h.keyHex)));
    await call('/events', h, { method: 'POST', body: JSON.stringify({ items }) });
  }
  const got = await call<{ items: { seq: number; data: string }[]; seq: number }>(`/events?after=${h.seq}`, h);
  const received = (await Promise.all(got.items.map((i) => open(i.data, h.keyHex)))).filter((e): e is HouseholdEvent => !!e);
  return { sent: sending.map((e) => e.eid), received, seq: got.seq };
}

/** Fold a sync result into the household as it is now. */
export function applySync(h: Household, r: { sent: string[]; received: HouseholdEvent[]; seq: number }): Household {
  const known = new Set(h.events.map((e) => e.eid));
  const fresh = r.received.filter((e) => !known.has(e.eid));
  const confirmed = new Set([...r.sent]);
  return {
    ...h,
    events: [...h.events, ...fresh],
    pending: h.pending.filter((e) => !confirmed.has(e.eid)),
    seq: Math.max(h.seq, r.seq),
    syncedAt: new Date().getTime(),
    error: null,
  };
}
