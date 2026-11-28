// The customer's Nyoni Couture account (a WordPress account on nyonicouture.com) and the
// backup of their sizes and designs. The session token lives in the phone's secure storage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Backup } from './backup';
import { config } from './config';

const TOKEN_KEY = 'nyoni.session';

export type Account = { email: string; firstName: string; canDelete: boolean };

export async function getToken(): Promise<string | null> {
  try {
    return Platform.OS === 'web' ? await AsyncStorage.getItem(TOKEN_KEY) : await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function setToken(token: string | null) {
  try {
    if (Platform.OS === 'web') {
      if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
      else await AsyncStorage.removeItem(TOKEN_KEY);
    } else if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {}
}

/** Adds the session to a request when signed in. */
export async function authHeaders(): Promise<Record<string, string>> {
  const t = await getToken();
  return t ? { authorization: `Bearer ${t}` } : {};
}

async function call(method: string, path: string, body?: unknown, signed = false) {
  if (!config.apiUrl) return { status: 0, data: { ok: false, reason: 'offline' } };
  try {
    const res = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(signed ? await authHeaders() : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json().catch(() => ({ ok: false })) };
  } catch {
    return { status: 0, data: { ok: false, reason: 'offline' } };
  }
}

export type SignInResult = { ok: true; account: Account; backup: Backup | null; isNew: boolean } | { ok: false; reason: string };

export async function sendCode(email: string): Promise<{ ok: boolean; reason?: string }> {
  const { data } = await call('POST', '/v1/auth/email/start', { email });
  return data;
}

async function finish(data: any): Promise<SignInResult> {
  if (!data?.ok) return { ok: false, reason: data?.reason || 'failed' };
  await setToken(data.token);
  return { ok: true, account: data.account, backup: data.profile ?? null, isNew: !!data.isNew };
}

export async function verifyCode(email: string, code: string, installId: string) {
  return finish((await call('POST', '/v1/auth/email/verify', { email, code, installId })).data);
}

export async function appleSignIn(identityToken: string, firstName: string, lastName: string, installId: string) {
  return finish((await call('POST', '/v1/auth/apple', { identityToken, firstName, lastName, installId })).data);
}

/** The signed-in account, 'signed-out' if the session ended, or null if the server can't be reached. */
export async function fetchAccount(): Promise<{ account: Account; backup: Backup | null } | 'signed-out' | null> {
  if (!(await getToken())) return 'signed-out';
  const { status, data } = await call('GET', '/v1/account', undefined, true);
  if (status === 401) {
    await setToken(null);
    return 'signed-out';
  }
  return data?.ok ? { account: data.account, backup: data.profileUnavailable ? null : data.profile ?? null } : null;
}

export async function uploadBackup(backup: Backup) {
  const { status } = await call('POST', '/v1/account/profile', { profile: backup }, true);
  return status === 200;
}

export async function signOut() {
  await call('POST', '/v1/auth/sign-out', {}, true);
  await setToken(null);
}

export async function deleteAccount(): Promise<{ ok: boolean; reason?: string }> {
  const { data } = await call('DELETE', '/v1/account', undefined, true);
  if (data?.ok) await setToken(null);
  return data;
}

export { makeBackup, mergeBackup, type Backup } from './backup';
