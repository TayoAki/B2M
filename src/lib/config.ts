// Things to set before you submit to the App Store.
export const config = {
  appName: 'Nyoni Couture',
  tagline: 'Made to measure',
  /** Base URL of the measurement API in /server, e.g. https://api.example.com */
  apiUrl: (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, ''),
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@example.com',
  company: process.env.EXPO_PUBLIC_COMPANY || 'Nyoni Couture',
  policyUpdated: 'November 27, 2026',
};
