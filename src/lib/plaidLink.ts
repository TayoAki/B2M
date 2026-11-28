import { createPlaidLinkSession } from 'react-native-plaid-link-sdk';

export type LinkResult = { publicToken: string; institution: string | null } | { cancelled: true; error?: string };

/** Opens Plaid Link (the native SDK; needs a development or store build, not Expo Go). */
export function openPlaidLink(token: string): Promise<LinkResult> {
  return new Promise((resolve, reject) => {
    createPlaidLinkSession({
      token,
      onSuccess: (s) => resolve({ publicToken: s.publicToken, institution: s.metadata.institution?.name ?? null }),
      onExit: (e) => resolve({ cancelled: true, error: e.error?.displayMessage || undefined }),
      onEvent: () => {},
    })
      .then((session) => session.open())
      .catch(reject);
  });
}
