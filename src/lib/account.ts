import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_BASE } from '../config';
import { type AppState, type Expense, sharedSpending } from './budget';
import { track } from './analytics';

/**
 * The Leftover account: sign in with an email link (or the code in it), keep the budget synced,
 * and let AI apps read it. The session token lives in the phone's secure storage (the browser's
 * storage on the web) and goes with each request as a header.
 */
const base = Platform.OS === 'web' ? '' : API_BASE;
const KEY = 'leftover.session';

export class SignedOut extends Error {
  constructor() {
    super('Signed out');
  }
}

async function readToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}
async function writeToken(token: string | null) {
  try {
    if (Platform.OS === 'web') {
      if (token) globalThis.localStorage?.setItem(KEY, token);
      else globalThis.localStorage?.removeItem(KEY);
    } else if (token) await SecureStore.setItemAsync(KEY, token);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Storage unavailable (private browsing): the session lasts until the app closes.
  }
}

let cached: string | null | undefined;
export async function sessionToken() {
  if (cached === undefined) cached = await readToken();
  return cached;
}
async function setSession(token: string | null) {
  cached = token;
  await writeToken(token);
}

export async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const token = auth ? await sessionToken() : null;
  if (auth && !token) throw new SignedOut();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(base + path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        // The app has no web origin; the server reads this as one (Better Auth's Expo plugin).
        ...(Platform.OS === 'web' ? {} : { 'expo-origin': 'leftover://' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.headers as Record<string, string>),
      },
    });
  } catch {
    throw new Error('No connection. Your budget is safe on this phone and will sync later.');
  } finally {
    clearTimeout(t);
  }
  if (res.status === 401 && auth) {
    await setSession(null);
    throw new SignedOut();
  }
  if (res.status === 429) throw new Error('Too many tries. Wait a few minutes and try again.');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || body?.message || 'Something went wrong. Please try again.');
  return body as T;
}

export type AccountInfo = { accounts: boolean; email: boolean; bank?: boolean; insights?: boolean; mcpUrl: string };

export type Insight = { kind: 'win' | 'watch' | 'tip'; title: string; body: string; action: { label: string; href: string } | null };
export type InsightsState = { available: boolean; on: boolean; insights: { headline: string; insights: Insight[]; generatedAt: string } | null; error?: string };
export const getInsights = () => call<InsightsState>('/api/me/insights');
export const refreshInsights = () => call<InsightsState>('/api/me/insights', { method: 'POST', body: '{}' });
export const setInsightsOn = (on: boolean) => call<{ on: boolean }>('/api/me/insights', { method: 'PUT', body: JSON.stringify({ on }) });
export const accountInfo = () => call<AccountInfo>('/api/account', {}, false);

/** Sends the email. The link opens the app (or the web app); the code works anywhere. */
export async function requestLink(email: string) {
  const callbackURL = Platform.OS === 'web' ? '/signin' : 'leftover://signin';
  await call('/api/auth/sign-in/magic-link', { method: 'POST', body: JSON.stringify({ email: email.trim(), callbackURL }) }, false);
  track('signin_requested');
}

export type User = { id: string; email: string; name: string };

/** Finishes signing in with the token from the link. */
export async function verifyLink(token: string): Promise<User> {
  let res: Response;
  try {
    res = await fetch(`${base}/api/auth/magic-link/verify?token=${encodeURIComponent(token)}`, { headers: { accept: 'application/json' } });
  } catch {
    throw new Error('No connection. Try the link again when you are online.');
  }
  const body = await res.json().catch(() => ({}));
  const session = res.headers.get('set-auth-token');
  if (res.status === 429) throw new Error('Too many tries. Wait a minute and try again.');
  if (!res.ok || !session) throw new Error(/expired|invalid/i.test(JSON.stringify(body)) || res.status === 400 ? 'This link has expired or was already used. Ask for a new one.' : 'Could not sign in. Ask for a new link.');
  await setSession(session);
  track('signed_in');
  return body.user as User;
}

/** Sign in with Apple's ID token (iPhone). Same session as an email sign-in; the same email joins the same account. */
export async function verifyApple(a: { token: string; nonce: string; firstName?: string; lastName?: string }): Promise<User> {
  let res: Response;
  try {
    res = await fetch(`${base}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(Platform.OS === 'web' ? {} : { 'expo-origin': 'leftover://' }) },
      body: JSON.stringify({
        provider: 'apple',
        idToken: { token: a.token, nonce: a.nonce, ...(a.firstName || a.lastName ? { user: { name: { firstName: a.firstName ?? '', lastName: a.lastName ?? '' } } } : {}) },
      }),
    });
  } catch {
    throw new Error('No connection. Try again when you are online.');
  }
  const body = await res.json().catch(() => ({}));
  const session = res.headers.get('set-auth-token');
  if (res.status === 429) throw new Error('Too many tries. Wait a minute and try again.');
  if (!res.ok || !session) throw new Error(/EMAIL_NOT_FOUND/i.test(JSON.stringify(body)) ? 'Apple did not share an email. Use your email instead.' : 'Sign in with Apple did not work. Use your email instead.');
  await setSession(session);
  track('signed_in');
  return body.user as User;
}

export async function verifyCode(email: string, code: string) {
  const { token } = await call<{ token: string }>('/api/signin/code', { method: 'POST', body: JSON.stringify({ email: email.trim(), code: code.trim() }) }, false);
  return verifyLink(token);
}

export type Me = { user: User; synced: boolean; rev: number; updatedAt: string | null; aiWrite: boolean; mcpUrl: string };
export const getMe = () => call<Me>('/api/me');

export type Pending = { id: string; kind: 'expense'; payload: Expense; source: string | null; at: string };
export type Remote = { state: AppState | null; rev: number; updatedAt?: string; aiWrite: boolean; pending: Pending[] };
export const pullState = () => call<Remote>('/api/me/state');

/**
 * Uploads the budget. The shared budget's key and its events stay on the phone; only this
 * person's share of joint spending goes up, without the partner's notes, so the AI's numbers match.
 */
export function pushState(state: AppState) {
  const shared = state.household ? sharedSpending(state).map((e) => ({ ...e, note: 'Shared spending' })) : [];
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return call<{ rev: number }>('/api/me/state', { method: 'PUT', body: JSON.stringify({ state: { ...state, household: null }, shared, tz }) });
}
export const ackPending = (ids: string[]) => call('/api/me/ack', { method: 'POST', body: JSON.stringify({ ids }) });
export const setAiWrite = (write: boolean) => call<{ aiWrite: boolean }>('/api/me/ai', { method: 'PUT', body: JSON.stringify({ write }) });

export type Connection = { id: string; name: string; site?: string | null; since: string };
export const connections = () => call<{ connections: Connection[] }>('/api/me/connections').then((r) => r.connections);
export const disconnect = (id: string) => call(`/api/me/connections/${encodeURIComponent(id)}`, { method: 'DELETE' });

export async function signOut() {
  await call('/api/auth/sign-out', { method: 'POST', body: '{}' }).catch(() => {});
  await setSession(null);
}
/** Deletes the account and everything saved with it. The budget on this phone stays. */
export async function deleteAccount() {
  await call('/api/auth/delete-user', { method: 'POST', body: '{}' });
  await setSession(null);
}
