// Checks a Sign in with Apple identity token (a JWT signed by Apple) without extra packages.
// Docs: developer.apple.com/documentation/sign_in_with_apple/verifying_a_user
import crypto from 'node:crypto';

const KEYS_URL = 'https://appleid.apple.com/auth/keys';
const ISSUER = 'https://appleid.apple.com';
const audiences = () => (process.env.APPLE_AUDIENCES || 'com.nyonicouture.fit').split(',').map((s) => s.trim()).filter(Boolean);

let fetchImpl = (...a) => fetch(...a);
let keys = { at: 0, list: [] };
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
  keys = { at: 0, list: [] };
}

async function appleKeys(force = false) {
  if (!force && keys.list.length && Date.now() - keys.at < 24 * 60 * 60 * 1000) return keys.list;
  const res = await fetchImpl(KEYS_URL, { signal: AbortSignal.timeout(10_000) });
  const data = await res.json();
  keys = { at: Date.now(), list: data.keys || [] };
  return keys.list;
}

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Returns { sub, email, emailVerified } for a valid token, or null. */
export async function verifyAppleToken(token) {
  if (typeof token !== 'string' || token.split('.').length !== 3) return null;
  const [h, p, sig] = token.split('.');
  let header, payload;
  try {
    header = b64json(h);
    payload = b64json(p);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;
  let jwk = (await appleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await appleKeys(true)).find((k) => k.kid === header.kid); // Apple rotates keys
  if (!jwk) return null;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== ISSUER || !audiences().includes(payload.aud) || !(payload.exp > now) || !payload.sub) return null;
  return {
    sub: String(payload.sub),
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
  };
}
