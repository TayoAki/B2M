/** Sign in with Apple is in the iPhone app only; the web signs in with email. */
export const appleAvailable = async () => false;
export type AppleResult = { token: string; nonce: string; firstName?: string; lastName?: string };
export async function appleSignIn(): Promise<AppleResult | null> {
  return null;
}
