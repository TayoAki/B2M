import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

/** Sign in with Apple, iPhone only. Apple gets a hash of a one-time nonce; the server gets the nonce itself and checks it. */
export const appleAvailable = () => AppleAuthentication.isAvailableAsync().catch(() => false);

export type AppleResult = { token: string; nonce: string; firstName?: string; lastName?: string };

/** null when the person closes the Apple sheet. */
export async function appleSignIn(): Promise<AppleResult | null> {
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const c = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    if (!c.identityToken) throw new Error('Apple did not send a sign-in token. Try again or use your email.');
    // Apple shares the name only the first time.
    return { token: c.identityToken, nonce, firstName: c.fullName?.givenName ?? undefined, lastName: c.fullName?.familyName ?? undefined };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw e instanceof Error ? e : new Error('Sign in with Apple did not work. Use your email instead.');
  }
}
