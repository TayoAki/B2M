// Things to set before you submit to the App Store.
export const config = {
  appName: 'B2M',
  tagline: 'Built to measure',
  /** Base URL of the measurement API in /server, e.g. https://api.example.com */
  apiUrl: (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, ''),
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@example.com',
  company: process.env.EXPO_PUBLIC_COMPANY || 'B2M',
  policyUpdated: 'November 27, 2026',
};
