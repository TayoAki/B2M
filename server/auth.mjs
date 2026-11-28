// Sign-in for the app. Accounts are WordPress (WooCommerce) customers; the app holds a
// session token. Two ways in: a 6-digit code emailed through the WordPress site, or Sign in
// with Apple. Signing in links any Square customers with the same email, so in-store
// purchases and invoices reach the customer's phone.
import crypto from 'node:crypto';
import { verifyAppleToken } from './apple.mjs';
import * as square from './square.mjs';
import * as db from './state.mjs';
import { removeSheet } from './designs.mjs';
import * as woo from './woo.mjs';
import { sendSignInCode } from './wpmail.mjs';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_PROFILE_BYTES = 100_000;

const codes = new Map(); // email -> { hash, expires, attempts, sentAt: [] }
const hmac = (s) => crypto.createHmac('sha256', process.env.AUTH_SECRET || process.env.BRIDGE_SECRET || 'dev-only').update(s).digest('hex');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export const accountsConfigured = () => woo.wooConfigured() && !!process.env.BRIDGE_SECRET;

export function normaliseEmail(e) {
  const email = String(e || '').trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(email) ? email : null;
}

/** Sends a sign-in code. Always answers the same way, so it can't be used to test addresses. */
export async function startEmail(rawEmail) {
  const email = normaliseEmail(rawEmail);
  if (!email) return { ok: false, reason: 'bad_email' };
  const now = Date.now();
  const prev = codes.get(email);
  const recent = (prev?.sentAt || []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= 5) return { ok: false, reason: 'too_many_codes' };
  if (recent.length && now - recent.at(-1) < 30_000) return { ok: true }; // a code was just sent
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  codes.set(email, { hash: hmac(`${email}:${code}`), expires: now + CODE_TTL_MS, attempts: 0, sentAt: [...recent, now] });
  const sent = await sendSignInCode(email, code);
  if (!sent) {
    codes.delete(email);
    return { ok: false, reason: 'email_failed' };
  }
  return { ok: true };
}

function checkCode(email, code) {
  const entry = codes.get(email);
  if (!entry || Date.now() > entry.expires) return 'expired';
  entry.attempts += 1;
  if (entry.attempts > MAX_ATTEMPTS) {
    codes.delete(email);
    return 'too_many_attempts';
  }
  const want = Buffer.from(entry.hash);
  const got = Buffer.from(hmac(`${email}:${String(code || '').trim()}`));
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return 'wrong_code';
  codes.delete(email);
  return 'ok';
}

/** Finds or creates the account for this email, linked to WordPress and Square. */
async function accountFor(email, { appleSub = null, firstName = '', lastName = '' } = {}) {
  let account = (appleSub && db.accountByIdentity(`apple:${appleSub}`)) || db.accountByIdentity(`email:${email}`);
  if (!account) {
    const existing = await woo.findCustomerByEmail(email);
    const customer = existing || (await woo.createCustomer({ email, firstName, lastName }));
    // Two app sign-ins for one WordPress user (e.g. Apple then email) share one account.
    const id = db.accountByWpCustomer(customer.id)?.id || crypto.randomUUID();
    account = db.saveAccount(id, {
      email,
      wpCustomerId: customer.id,
      firstName: customer.first_name || firstName || '',
      wpRole: customer.role || 'customer',
      createdNew: !existing,
    });
  }
  const id = account.id;
  db.addIdentity(`email:${email}`, id);
  if (appleSub) db.addIdentity(`apple:${appleSub}`, id);
  // Link in-store and invoice customers with the same email. Failure here is not fatal.
  if (square.squareConfigured()) {
    try {
      const ids = await square.customersByEmail(email);
      const merged = [...new Set([...(db.getAccount(id).squareCustomerIds || []), ...ids])];
      db.saveAccount(id, { squareCustomerIds: merged });
    } catch {
      // Square unreachable; the next sign-in or purchase links them.
    }
  }
  return db.getAccount(id);
}

async function signedIn(account, installId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.addSession(sha(token), account.id);
  if (installId) db.linkDeviceToAccount(installId, account.id);
  let profile = null;
  try {
    profile = woo.profileOf(await woo.getCustomer(account.wpCustomerId));
  } catch {
    // Sign-in still works; the app keeps what is on the phone and uploads it later.
  }
  const isNew = !!account.createdNew;
  if (isNew) db.saveAccount(account.id, { createdNew: false });
  return { ok: true, token, account: publicAccount(account), profile, isNew };
}

const publicAccount = (a) => ({ email: a.email, firstName: a.firstName || '', canDelete: a.wpRole === 'customer' || a.wpRole === 'subscriber' });

export async function verifyEmail(rawEmail, code, installId) {
  const email = normaliseEmail(rawEmail);
  if (!email) return { ok: false, reason: 'bad_email' };
  const r = checkCode(email, code);
  if (r !== 'ok') return { ok: false, reason: r };
  return signedIn(await accountFor(email), installId);
}

export async function appleSignIn(identityToken, { firstName = '', lastName = '' } = {}, installId) {
  const apple = await verifyAppleToken(identityToken);
  if (!apple) return { ok: false, reason: 'bad_token' };
  const known = db.accountByIdentity(`apple:${apple.sub}`);
  // Apple only shares the email the first time; after that the Apple ID is enough.
  const email = apple.email || known?.email;
  if (!email) return { ok: false, reason: 'no_email' };
  return signedIn(await accountFor(email, { appleSub: apple.sub, firstName, lastName }), installId);
}

/** The account for a request's `Authorization: Bearer <token>`, or null. */
export function accountFromRequest(req) {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const hash = sha(m[1]);
  const account = db.sessionAccount(hash);
  return account ? { ...account, hash } : null;
}

export async function me(account) {
  let profile = null;
  try {
    profile = woo.profileOf(await woo.getCustomer(account.wpCustomerId));
  } catch {
    return { ok: true, account: publicAccount(account), profile: null, profileUnavailable: true };
  }
  return { ok: true, account: publicAccount(account), profile };
}

export async function saveProfile(account, profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return { ok: false, reason: 'bad_request' };
  const raw = JSON.stringify(profile);
  if (raw.length > MAX_PROFILE_BYTES) return { ok: false, reason: 'too_large' };
  await woo.saveProfile(account.wpCustomerId, profile);
  return { ok: true };
}

export function signOut(account) {
  db.removeSession(account.hash);
  return { ok: true };
}

/**
 * Deletes the customer's WordPress account and everything the app's server holds for it.
 * Staff and admin accounts are never deleted from the app.
 */
export async function deleteAccount(account) {
  if (!(account.wpRole === 'customer' || account.wpRole === 'subscriber')) return { ok: false, reason: 'staff_account' };
  try {
    await woo.deleteCustomer(account.wpCustomerId);
  } catch (e) {
    if (e.status !== 404) throw e; // already gone is fine
  }
  for (const t of db.sheetTokensFor({ accountId: account.id })) removeSheet(t);
  db.removeAccount(account.id);
  return { ok: true };
}

/** For tests. */
export function _codes() {
  return codes;
}
