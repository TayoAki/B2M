import { Platform } from 'react-native';
import { API_BASE } from '../config';
import type { Price } from './portfolioData';

// On the web build the API lives on the same site; the phone apps call the deployed server.
const base = Platform.OS === 'web' ? '' : API_BASE;

export type CoinMatch = { id: string; symbol: string; name: string; rank: number | null };

async function getJson<T>(path: string, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(base + path, { signal: ctrl.signal });
    if (!res.ok) throw new Error(res.status === 429 ? 'Prices are busy right now. Try again in a minute.' : 'Could not reach prices.');
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Prices took too long. Check your connection.');
    throw e instanceof Error && e.message ? e : new Error('Could not reach prices.');
  } finally {
    clearTimeout(t);
  }
}

/** Coins matching a name or symbol, best known first. */
export async function searchCoins(query: string): Promise<CoinMatch[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = await getJson<{ coins: CoinMatch[] }>(`/api/crypto/search?q=${encodeURIComponent(q)}`);
  return data.coins;
}

/** Current prices for the given coins, in the user's currency, in cents. */
export async function fetchPrices(ids: string[], vs: string): Promise<Record<string, Price>> {
  if (!ids.length) return {};
  const data = await getJson<{ prices: Record<string, { price: number; change24h: number | null }>; at: number }>(
    `/api/crypto/prices?ids=${ids.map(encodeURIComponent).join(',')}&vs=${vs}`,
  );
  const out: Record<string, Price> = {};
  for (const [id, p] of Object.entries(data.prices)) {
    if (typeof p.price === 'number' && p.price >= 0) out[id] = { cents: p.price * 100, change24h: p.change24h, at: data.at, vs };
  }
  return out;
}
