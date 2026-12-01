// Things to set before you submit to the App Store.
export const config = {
  appName: 'Nyoni Couture',
  tagline: 'Made to measure',
  /** Base URL of the measurement API in /server, e.g. https://api.example.com */
  apiUrl: (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, ''),
  /**
   * Where the on-device pose engine (public/pose/, part of the web build) is served from. The
   * native app loads it into a hidden web view; photos are handed to it on the phone, never sent.
   */
  poseUrl: (process.env.EXPO_PUBLIC_POSE_URL || (process.env.EXPO_PUBLIC_WEB_URL ? `${process.env.EXPO_PUBLIC_WEB_URL.replace(/\/$/, '')}/pose/` : '/pose/')).replace(/\/?$/, '/'),
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@example.com',
  company: process.env.EXPO_PUBLIC_COMPANY || 'Nyoni Couture',
  policyUpdated: 'December 1, 2026',
};
