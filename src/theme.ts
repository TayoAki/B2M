import { Platform } from 'react-native';

// Nyoni Couture palette, taken from the live storefront.
export const c = {
  paper: '#F4F0E8',
  card: '#FFFFFF',
  ink: '#0B0B0C',
  body: '#2B2E3A',
  muted: '#62605C',
  line: '#E7E1D6',
  /** Gold for tape lines, links and small accents on light backgrounds. */
  chalk: '#806431',
  /** The storefront's button gold. Use with ink text. */
  gold: '#C4A46A',
  /** Backdrop behind suit previews. */
  stage: '#ECE6DA',
  night: '#0B0B0C',
  good: '#2F6B4F',
  goodBg: '#E8F1EB',
  warnBg: '#F6EBD8',
  warn: '#7A4A12',
};

export const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia, "Times New Roman", serif',
});

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 10, md: 16, pill: 999 };
