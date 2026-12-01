import { Platform } from 'react-native';

// Nyoni Couture palette, taken from the live storefront.
export const c = {
  /** Screen background: charcoal. */
  paper: '#121214',
  /** Raised surfaces: cards, fields, sheets. */
  card: '#1C1C1F',
  /** Headlines and primary text. */
  ink: '#F4F0E8',
  body: '#D3CEC4',
  muted: '#9C978E',
  line: '#2C2C31',
  /** Gold for tape lines, links and small accents. */
  chalk: '#C9A96A',
  /** Button and selection gold. Use with night text. */
  gold: '#C9A96A',
  goldLight: '#E9D29B',
  /** Backdrop behind suit previews. */
  stage: '#19191C',
  /** Near-black: text on gold. */
  night: '#0B0B0C',
  good: '#86CFA6',
  goodBg: '#14241B',
  warnBg: '#2A2216',
  warn: '#E8B36A',
  danger: '#E8857E',
};

export const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia, "Times New Roman", serif',
});

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { sm: 10, md: 16, pill: 999 };
