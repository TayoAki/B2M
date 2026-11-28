import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { pool } from './db';

/**
 * Two-step verification before anything that touches a bank. The email link is the first factor;
 * the second is one of:
 *  - this phone: a random key the app keeps in secure storage behind Face ID, Touch ID or the
 *    passcode, used to sign a one-time challenge (the enrolled device, unlocked by its owner);
 *  - an authenticator app (RFC 6238 time-based codes);
 *  - a one-time backup code.
 * A session that passed the second factor counts as verified for STEP_UP_MS.
 */
export const STEP_UP_MS = 10 * 60 * 1000;
const ISSUER = 'Leftover';

function db() {
  if (!pool) throw new Error('no database');
  return pool;
}

const key = () => Buffer.from(hkdfSync('sha256', process.env.MFA_KEY || process.env.BETTER_AUTH_SECRET || 'local-development-secret-change-me-0123456789', 'leftover', 'mfa-secrets', 32));
const seal = (raw: Buffer) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(raw), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
};
const open = (sealed: string) => {
  const b = Buffer.from(sealed, 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export async function ensureMfaTables() {
  if (!pool) return;
  await pool.query(`
    create table if not exists user_mfa (
      user_id text primary key references "user"(id) on delete cascade,
      device_secret text,
      device_name text,
      totp_secret text,
      totp_pending text,
      backup_codes jsonb not null default '[]',
      totp_last_step bigint not null default 0,
      created_at timestamptz not null default now()
    );
    create table if not exists mfa_session (
      session_id text primary key,
      user_id text not null references "user"(id) on delete cascade,
      challenge text,
      challenge_at timestamptz,
      verified_at timestamptz,
      failures integer not null default 0
    );
  `);
}

type Row = { device_secret: string | null; device_name: string | null; totp_secret: string | null; totp_pending: string | null; backup_codes: string[]; totp_last_step: string };
const row = async (userId: string): Promise<Row | null> => (await db().query('select * from user_mfa where user_id = $1', [userId])).rows[0] ?? null;

export async function status(userId: string, sessionId: string) {
  const r = await row(userId);
  const s = (await db().query('select verified_at from mfa_session where session_id = $1', [sessionId])).rows[0];
  return {
    device: !!r?.device_secret,
    deviceName: r?.device_name ?? null,
    authenticator: !!r?.totp_secret,
    backupCodesLeft: r?.backup_codes.length ?? 0,
    enrolled: !!(r?.device_secret || r?.totp_secret),
    verifiedUntil: s?.verified_at ? new Date(new Date(s.verified_at).getTime() + STEP_UP_MS).toISOString() : null,
  };
}

/** Whether this session passed the second factor recently enough for a bank action. */
export async function stepUpOk(sessionId: string) {
  const s = (await db().query('select verified_at from mfa_session where session_id = $1', [sessionId])).rows[0];
  return !!s?.verified_at && Date.now() - new Date(s.verified_at).getTime() < STEP_UP_MS;
}

async function markVerified(userId: string, sessionId: string) {
  await db().query(
    `insert into mfa_session (session_id, user_id, verified_at, failures) values ($1, $2, now(), 0)
     on conflict (session_id) do update set verified_at = now(), challenge = null, failures = 0`,
    [sessionId, userId],
  );
}

/** Too many wrong answers on one session locks it out of verifying; signing in again resets it. */
async function failed(userId: string, sessionId: string) {
  const r = await db().query(
    `insert into mfa_session (session_id, user_id, failures) values ($1, $2, 1)
     on conflict (session_id) do update set failures = mfa_session.failures + 1 returning failures`,
    [sessionId, userId],
  );
  return Number(r.rows[0].failures);
}
async function lockedOut(sessionId: string) {
  const s = (await db().query('select failures from mfa_session where session_id = $1', [sessionId])).rows[0];
  return Number(s?.failures ?? 0) >= 8;
}

/**
 * Adding or replacing a factor: free for the first one (right after signing in by email), and
 * after that only from a session that just verified, so a stolen inbox cannot swap the factor.
 */
async function mayEnroll(userId: string, sessionId: string) {
  const r = await row(userId);
  return !(r?.device_secret || r?.totp_secret) || (await stepUpOk(sessionId));
}

/** Ten one-time codes, shown once. Stored as hashes. */
async function issueBackupCodes(userId: string) {
  const codes = Array.from({ length: 10 }, () => randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
  await db().query('update user_mfa set backup_codes = $2 where user_id = $1', [userId, JSON.stringify(codes.map(sha))]);
  return codes;
}
async function ensureRow(userId: string) {
  await db().query('insert into user_mfa (user_id) values ($1) on conflict (user_id) do nothing', [userId]);
}

// ---- This phone ----
export async function enrollDevice(userId: string, sessionId: string, secretB64: string, name: string) {
  if (!(await mayEnroll(userId, sessionId))) return { error: 'Verify with your current method first.' };
  const secret = Buffer.from(secretB64, 'base64');
  if (secret.length !== 32) return { error: 'bad key' };
  const first = !(await row(userId))?.backup_codes?.length;
  await ensureRow(userId);
  await db().query('update user_mfa set device_secret = $2, device_name = $3 where user_id = $1', [userId, seal(secret), name.slice(0, 60) || 'This phone']);
  await markVerified(userId, sessionId);
  return { ok: true, backupCodes: first ? await issueBackupCodes(userId) : undefined };
}

export async function challenge(userId: string, sessionId: string) {
  const c = randomBytes(32).toString('base64');
  await db().query(
    `insert into mfa_session (session_id, user_id, challenge, challenge_at) values ($1, $2, $3, now())
     on conflict (session_id) do update set challenge = excluded.challenge, challenge_at = now()`,
    [sessionId, userId, c],
  );
  return c;
}

export async function verifyDevice(userId: string, sessionId: string, signatureB64: string) {
  if (await lockedOut(sessionId)) return false;
  const r = await row(userId);
  const s = (await db().query('select challenge, challenge_at from mfa_session where session_id = $1', [sessionId])).rows[0];
  if (!r?.device_secret || !s?.challenge || Date.now() - new Date(s.challenge_at).getTime() > 120_000) return false;
  const want = createHmac('sha256', open(r.device_secret)).update(s.challenge).digest();
  const ok = same(want, Buffer.from(signatureB64, 'base64'));
  if (!ok) {
    await failed(userId, sessionId);
    return false;
  }
  await markVerified(userId, sessionId); // also clears the challenge, so it works once
  return true;
}

// ---- Authenticator app (RFC 6238: SHA-1, 6 digits, 30 seconds) ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32 = (buf: Buffer) => {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
};
export function totpAt(secret: Buffer, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}
/** The step a code matches, allowing one step of clock drift either way; null if none. */
function matchStep(secret: Buffer, code: string, now = Date.now()) {
  const step = Math.floor(now / 30_000);
  for (const d of [0, -1, 1]) if (totpAt(secret, step + d) === code) return step + d;
  return null;
}

export async function setupAuthenticator(userId: string, sessionId: string, email: string) {
  if (!(await mayEnroll(userId, sessionId))) return { error: 'Verify with your current method first.' };
  const secret = randomBytes(20);
  await ensureRow(userId);
  await db().query('update user_mfa set totp_pending = $2 where user_id = $1', [userId, seal(secret)]);
  const key32 = base32(secret);
  const uri = `otpauth://totp/${encodeURIComponent(`${ISSUER}:${email}`)}?secret=${key32}&issuer=${ISSUER}&algorithm=SHA1&digits=6&period=30`;
  const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return { key: key32.replace(/(.{4})/g, '$1 ').trim(), uri, qrSvg };
}

export async function confirmAuthenticator(userId: string, sessionId: string, code: string) {
  const r = await row(userId);
  if (!r?.totp_pending) return { error: 'Start setup again.' };
  const secret = open(r.totp_pending);
  const step = matchStep(secret, code.replace(/\s/g, ''));
  if (step === null) {
    await failed(userId, sessionId);
    return { error: 'That code did not match. Check the time on your phone and try the newest code.' };
  }
  const first = !r.backup_codes?.length;
  await db().query('update user_mfa set totp_secret = totp_pending, totp_pending = null, totp_last_step = $2 where user_id = $1', [userId, step]);
  await markVerified(userId, sessionId);
  return { ok: true, backupCodes: first ? await issueBackupCodes(userId) : undefined };
}

export async function verifyAuthenticator(userId: string, sessionId: string, code: string) {
  if (await lockedOut(sessionId)) return false;
  const r = await row(userId);
  if (!r?.totp_secret) return false;
  const step = matchStep(open(r.totp_secret), code.replace(/\s/g, ''));
  // Each code works once: a step at or before the last one used is refused.
  if (step === null || step <= Number(r.totp_last_step)) {
    await failed(userId, sessionId);
    return false;
  }
  await db().query('update user_mfa set totp_last_step = $2 where user_id = $1', [userId, step]);
  await markVerified(userId, sessionId);
  return true;
}

export async function verifyBackupCode(userId: string, sessionId: string, code: string) {
  if (await lockedOut(sessionId)) return false;
  const r = await row(userId);
  const h = sha(code.trim().toLowerCase());
  if (!r?.backup_codes.includes(h)) {
    await failed(userId, sessionId);
    return false;
  }
  await db().query('update user_mfa set backup_codes = $2 where user_id = $1', [userId, JSON.stringify(r.backup_codes.filter((x) => x !== h))]);
  await markVerified(userId, sessionId);
  return true;
}

/** Turning a method off needs a fresh verification. */
export async function removeMethod(userId: string, sessionId: string, method: 'device' | 'authenticator') {
  if (!(await stepUpOk(sessionId))) return { error: 'Verify first.' };
  const r = await row(userId);
  const other = method === 'device' ? r?.totp_secret : r?.device_secret;
  if (!other) return { error: 'Keep at least one way to verify, or your bank connections would be locked.' };
  await db().query(`update user_mfa set ${method === 'device' ? 'device_secret = null, device_name = null' : 'totp_secret = null'} where user_id = $1`, [userId]);
  return { ok: true };
}
