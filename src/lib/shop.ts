// The Nyoni Couture shop: Square catalog and stock through the app's API, and Square checkout.
import { Platform } from 'react-native';
import { authHeaders } from './account';
import { config } from './config';

export type Location = { id: string; name: string; address: string };
export type Variation = {
  id: string;
  name: string;
  price: number; // cents
  currency: string;
  jacketSize: number | null;
  tracked: boolean;
  stock: Record<string, number>;
  available: boolean;
};
export type Item = {
  id: string;
  name: string;
  description: string;
  category: string;
  images: string[];
  variations: Variation[];
  available: boolean;
  soldAt: string[];
};
export type Catalog = { locations: Location[]; categories: { name: string; count: number }[]; items: Item[] };
export type Order = {
  id: string;
  createdAt: string;
  itemName: string;
  variationName: string;
  image: string | null;
  store: string | null;
  delivery: boolean;
  total: number;
  status: { label: string; tone: 'good' | 'info' | 'warn' | 'muted' };
  checkoutUrl: string | null;
};

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatPrice = (cents: number) => money.format(cents / 100);
export const priceFrom = (i: Item) => Math.min(...i.variations.map((v) => v.price));

/** Variations of this item in the given jacket size (e.g. 40 for a 40R). */
export const inSize = (i: Item, jacket: number | null) => (jacket ? i.variations.filter((v) => v.jacketSize === jacket) : []);

let cache: { at: number; data: Catalog } | null = null;

export async function loadCatalog(force = false): Promise<Catalog | null> {
  if (!force && cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.data;
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}/v1/shop/catalog`);
    const data = await res.json();
    if (!res.ok || !data.ok) return cache?.data ?? null;
    cache = { at: Date.now(), data };
    return data;
  } catch {
    return cache?.data ?? null;
  }
}

export const cachedItem = (id: string) => cache?.data.items.find((i) => i.id === id) ?? null;

export type CheckoutResult = { ok: true; url: string } | { ok: false; reason: 'out_of_stock' | 'bad_store' | 'split' | 'need_state' | 'failed'; variationIds?: string[] };

export async function startCheckout(body: {
  installId: string;
  variationId?: string;
  lines?: { variationId: string; quantity: number }[];
  locationId?: string;
  delivery: boolean;
  /** For delivery: the state (and ZIP) that set shipping and tax. */
  shipTo?: { state: string; zip?: string };
}): Promise<CheckoutResult> {
  if (!config.apiUrl) return { ok: false, reason: 'failed' };
  try {
    const res = await fetch(`${config.apiUrl}/v1/shop/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(body.lines ? body : { ...body, quantity: 1 }),
    });
    const data = await res.json();
    if (res.ok && data.ok) return { ok: true, url: data.url };
    if (data.reason === 'need_state') return { ok: false, reason: 'need_state' };
    if (data.reason === 'out_of_stock' || data.reason === 'bad_store' || data.reason === 'split') {
      cache = null; // stock changed; refetch next time
      return { ok: false, reason: data.reason, variationIds: data.variationIds };
    }
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function loadOrders(installId: string): Promise<Order[] | null> {
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}/v1/shop/orders`, { headers: { 'x-install-id': installId, ...(await authHeaders()) } });
    const data = await res.json();
    return res.ok && data.ok ? data.orders : null;
  } catch {
    return null;
  }
}

export type NotifyPrefs = { reminders: boolean; orders: boolean; offers: boolean };

/** Tells the server which notifications this phone wants, and where to send them. */
export type Traits = { jacketSize: number | null; store: string | null; scanned: boolean };

export async function registerDevice(installId: string, token: string | null, prefs: NotifyPrefs, traits?: Traits) {
  if (!config.apiUrl) return false;
  try {
    const res = await fetch(`${config.apiUrl}/v1/devices`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        installId,
        token,
        platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
        prefs,
        traits,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Removes this phone, its push token and its order links from the server. */
export async function forgetDevice(installId: string) {
  if (!config.apiUrl) return;
  await fetch(`${config.apiUrl}/v1/devices`, { method: 'DELETE', headers: { 'x-install-id': installId } }).catch(() => {});
}

/** "Tell me when it's back" for a sold-out size. */
export async function setWatch(installId: string, variationId: string, on: boolean) {
  if (!config.apiUrl) return false;
  try {
    const res = await fetch(`${config.apiUrl}/v1/shop/watch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installId, variationId, on }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadWatches(installId: string): Promise<string[]> {
  if (!config.apiUrl) return [];
  try {
    const res = await fetch(`${config.apiUrl}/v1/shop/watches`, { headers: { 'x-install-id': installId } });
    const data = await res.json();
    return data.ok ? data.variationIds : [];
  } catch {
    return [];
  }
}

/** Counts a tap on a staff announcement, so staff can see what worked. */
export function reportOpened(installId: string, campaignId: string) {
  if (!config.apiUrl) return;
  fetch(`${config.apiUrl}/v1/push/opened`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ installId, campaignId }),
  }).catch(() => {});
}
