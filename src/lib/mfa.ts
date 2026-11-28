import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { call } from './account';

/**
 * Two-step verification: after the email link, confirm it is you with this phone (a key kept
 * behind Face ID, Touch ID or the passcode), an authenticator app, or a backup code. Needed
 * before connecting or removing a bank.
 */
export type MfaStatus = { device: boolean; deviceName: string | null; authenticator: boolean; backupCodesLeft: number; enrolled: boolean; verifiedUntil: string | null };
export const mfaStatus = () => call<MfaStatus>('/api/mfa');
export const isVerified = (s: MfaStatus) => !!s.verifiedUntil && new Date(s.verifiedUntil).getTime() > new Date().getTime() + 15_000;

const DEVICE_KEY = 'leftover.mfa.device';
const PROMPT = { requireAuthentication: true, authenticationPrompt: 'Confirm it is you' } as const;

/** Whether this phone can hold a key behind Face ID, Touch ID or a passcode. */
export function deviceFactorAvailable() {
  if (Platform.OS === 'web') return false;
  try {
    return SecureStore.canUseBiometricAuthentication();
  } catch {
    return false;
  }
}

const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return globalThis.btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(globalThis.atob(s), (c) => c.charCodeAt(0));

/** HMAC-SHA256, built on the platform's SHA-256. */
async function hmac(keyBytes: Uint8Array, message: Uint8Array) {
  const block = 64;
  let k = keyBytes;
  if (k.length > block) k = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, k as unknown as BufferSource));
  const pad = new Uint8Array(block);
  pad.set(k);
  const inner = new Uint8Array(block + message.length);
  const outer = new Uint8Array(block + 32);
  for (let i = 0; i < block; i++) {
    inner[i] = pad[i] ^ 0x36;
    outer[i] = pad[i] ^ 0x5c;
  }
  inner.set(message, block);
  const ih = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, inner as unknown as BufferSource));
  outer.set(ih, block);
  return new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, outer as unknown as BufferSource));
}

/** Set up this phone: a new random key, locked behind Face ID, shared once with the server. */
export async function enrollDevice(name: string) {
  const secret = getRandomBytes(32);
  const encoded = b64(secret);
  await SecureStore.setItemAsync(DEVICE_KEY, encoded, PROMPT);
  return call<{ ok: true; backupCodes?: string[] }>('/api/mfa/device/enroll', { method: 'POST', body: JSON.stringify({ secret: encoded, name }) });
}

/** Confirm with this phone: Face ID unlocks the key, which signs the server's one-time challenge. */
export async function verifyWithDevice() {
  const { challenge } = await call<{ challenge: string }>('/api/mfa/challenge', { method: 'POST', body: '{}' });
  let stored: string | null;
  try {
    stored = await SecureStore.getItemAsync(DEVICE_KEY, PROMPT);
  } catch {
    throw new Error('Face ID did not confirm it. Try again, or use another way.');
  }
  if (!stored) throw new Error('This phone is not set up for this account. Use another way to confirm.');
  const sig = await hmac(unb64(stored), new TextEncoder().encode(challenge));
  await call('/api/mfa/device/verify', { method: 'POST', body: JSON.stringify({ signature: b64(sig) }) });
}
/** Whether this phone holds a key (without asking for Face ID). */
export async function hasDeviceKey() {
  if (Platform.OS === 'web') return false;
  try {
    return (await SecureStore.getItemAsync(DEVICE_KEY + '.set')) === '1';
  } catch {
    return false;
  }
}
export async function rememberDeviceKey() {
  await SecureStore.setItemAsync(DEVICE_KEY + '.set', '1').catch(() => {});
}

export const setupAuthenticator = () => call<{ key: string; uri: string; qrSvg: string }>('/api/mfa/authenticator/setup', { method: 'POST', body: '{}' });
export const confirmAuthenticator = (code: string) => call<{ ok: true; backupCodes?: string[] }>('/api/mfa/authenticator/confirm', { method: 'POST', body: JSON.stringify({ code }) });
export const verifyAuthenticator = (code: string) => call('/api/mfa/authenticator/verify', { method: 'POST', body: JSON.stringify({ code }) });
export const verifyBackupCode = (code: string) => call('/api/mfa/backup/verify', { method: 'POST', body: JSON.stringify({ code }) });
export const removeMethod = (method: 'device' | 'authenticator') => call('/api/mfa/remove', { method: 'POST', body: JSON.stringify({ method }) });
