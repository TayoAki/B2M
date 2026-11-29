import { cimd } from '@better-auth/cimd';
import { expo } from '@better-auth/expo';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { mcp } from '@better-auth/mcp';
import { betterAuth } from 'better-auth';
import { bearer, jwt, magicLink } from 'better-auth/plugins';
import { pool } from './db';
import { randomInt } from 'node:crypto';
import { sendSignInEmail } from './email';
import { removeAll } from './plaid';

/**
 * Accounts: everyone signs in with a link sent to their email. The same account lets Claude,
 * ChatGPT and other AI apps connect over MCP with OAuth, so they can read the person's budget.
 */
import { touch } from './admin';

export const PORT = Number(process.env.PORT) || 3000;
export const BASE = (process.env.BETTER_AUTH_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
export const MCP_URL = `${BASE}/mcp`;
const PROD = process.env.NODE_ENV === 'production';

if (PROD && (process.env.BETTER_AUTH_SECRET || '').length < 32) throw new Error('BETTER_AUTH_SECRET must be at least 32 characters');

/**
 * Where the link in the email goes. The app asks with leftover://, so the email opens a small page
 * that hands the link to the app. The web app asks with /signin. Anything else (the sign-in page an
 * AI app opens) uses Better Auth's own link, which signs in and carries on where it left off.
 */
export function emailLink(url: string, token: string) {
  const callback = new URL(url).searchParams.get('callbackURL') || '';
  if (callback.startsWith('leftover://')) return `${BASE}/link?token=${encodeURIComponent(token)}`;
  if (callback === '/signin' || callback.startsWith('/signin?')) return `${BASE}/signin?token=${encodeURIComponent(token)}`;
  return url;
}

/**
 * A 6-digit code in the same email, for opening it on another device than the one signing in.
 * It stands for the link's token: five wrong tries and it stops working.
 */
const codes = new Map<string, { code: string; token: string; tries: number; exp: number }>();
export function redeemCode(email: string, code: string): string | null {
  const key = email.trim().toLowerCase();
  const c = codes.get(key);
  if (!c || c.exp < Date.now() || c.tries >= 5) {
    codes.delete(key);
    return null;
  }
  if (c.code !== code.trim()) {
    c.tries++;
    return null;
  }
  codes.delete(key);
  return c.token;
}

/** The iPhone app's bundle ID: the audience of Apple ID tokens it sends. */
export const APPLE_BUNDLE = process.env.APPLE_BUNDLE_ID || 'com.ugcmediakits.leftover';

/** Other web addresses the site is served on (comma-separated), e.g. the Railway URL once a custom domain is the main one. */
const EXTRA_ORIGINS = (process.env.TRUSTED_ORIGINS || '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);

export const auth = betterAuth({
  appName: 'Leftover',
  baseURL: BASE,
  basePath: '/api/auth',
  secret: process.env.BETTER_AUTH_SECRET || 'local-development-secret-change-me-0123456789',
  database: pool ?? undefined,
  trustedOrigins: [BASE, ...EXTRA_ORIGINS, 'leftover://', 'https://appleid.apple.com', ...(PROD ? [] : ['http://localhost:8081'])],
  // Sign in with Apple from the iPhone app: it sends Apple's ID token, checked against the app's
  // bundle ID. No web redirect flow, so no Apple client secret is needed.
  socialProviders: {
    apple: { clientId: APPLE_BUNDLE, appBundleIdentifier: APPLE_BUNDLE, clientSecret: '', disableSignUp: false },
  },
  // Apple verifies the email it shares, so an Apple sign-in with the same email joins the existing account.
  account: { accountLinking: { enabled: true, trustedProviders: ['apple'] } },
  // The OAuth provider issues its own access tokens; Better Auth's /token is not needed.
  disabledPaths: ['/token'],
  // freshAge 0: deleting the account from the app works on any valid session, not only a new one.
  session: { expiresIn: 60 * 60 * 24 * 90, updateAge: 60 * 60 * 24, freshAge: 0 },
  // Disconnect their banks with Plaid first, so nothing keeps syncing (or billing) after they go.
  user: { deleteUser: { enabled: true, beforeDelete: async (user) => removeAll(user.id) } },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 120,
    customRules: { '/sign-in/magic-link': { window: 600, max: Number(process.env.MAGIC_LINK_MAX) || 6 } },
  },
  // Railway's edge sets x-real-ip to the person's address (x-forwarded-for holds a chain, which Better Auth will not trust on its own).
  advanced: { ipAddress: { ipAddressHeaders: ['x-real-ip', 'x-forwarded-for'] } },
  plugins: [
    magicLink({
      expiresIn: 600,
      // Sending and verifying, per address. Sending also has its own cap above (emails cost money).
      rateLimit: { window: 60, max: Number(process.env.MAGIC_LINK_MAX) || 10 },
      sendMagicLink: async ({ email, url, token }) => {
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        if (codes.size > 10000) codes.clear();
        codes.set(email.trim().toLowerCase(), { code, token, tries: 0, exp: Date.now() + 600_000 });
        await sendSignInEmail(email, emailLink(url, token), code);
      },
    }),
    // The app has no web origin; it says leftover:// in an expo-origin header, which this maps to Origin.
    expo(),
    // The app keeps its session token in the phone's secure storage and sends it as a header.
    bearer({ requireSignature: true }),
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      loginPage: '/oauth/sign-in',
      consentPage: '/oauth/consent',
      resource: MCP_URL,
      // Claude and ChatGPT register themselves the first time someone connects.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: 'mcp-2026-07-28' }),
  ],
});

export async function migrate() {
  if (!pool) return;
  const { getMigrations } = await import('better-auth/db/migration');
  const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(auth.options);
  if (toBeCreated.length || toBeAdded.length) {
    console.log(`[db] migrating: ${[...toBeCreated, ...toBeAdded].map((t) => t.table).join(', ')}`);
    await runMigrations();
  }
}

/** The signed-in person for an app or web request (cookie, or the app's stored cookie header). */
export async function userOf(headers: Headers) {
  const s = await auth.api.getSession({ headers });
  if (s) touch(s.user.id, headers.get('user-agent') || '');
  return s?.user ?? null;
}

/** The signed-in person and their session (for two-step verification, which is per session). */
export async function sessionOf(headers: Headers) {
  const s = await auth.api.getSession({ headers });
  if (s) touch(s.user.id, headers.get('user-agent') || '');
  return s ? { user: s.user, sessionId: s.session.id } : null;
}
