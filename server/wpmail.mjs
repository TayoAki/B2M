// Sends sign-in codes through the WordPress site's own email set-up (WP Mail SMTP), via the
// Nyoni Couture App Bridge plugin. The plugin writes the email itself from a fixed template;
// this only passes the address and the code, signed with BRIDGE_SECRET.
import crypto from 'node:crypto';

const base = () => (process.env.WP_URL || process.env.WOO_URL || 'https://nyonicouture.com').replace(/\/$/, '');

let fetchImpl = (...a) => fetch(...a);
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
}

export async function sendSignInCode(email, code) {
  const secret = process.env.BRIDGE_SECRET;
  if (!secret) return false;
  const raw = JSON.stringify({ to: email, code, at: Date.now() });
  try {
    const res = await fetchImpl(`${base()}/wp-json/nyoni/v1/app-mail`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-nyoni-signature': crypto.createHmac('sha256', secret).update(raw).digest('base64') },
      body: raw,
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
