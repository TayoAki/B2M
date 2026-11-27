import { Appearance } from 'react-native';

const light = {
  bg: '#F5F3EE',
  card: '#FFFFFF',
  ink: '#15150F', // main text
  sub: '#66655E',
  faint: '#706E65', // quiet text: still at least 4.5:1 on bg and cards
  line: '#E8E5DD',
  chip: '#ECE9E1',
  accent: '#2F6B4F',
  onAccent: '#FFFFFF',
  lime: '#C8F169',
  onLime: '#15150F', // text and icons on lime, in both modes
  strong: '#15150F', // the hero, primary buttons and selected chips
  onStrong: '#FFFFFF',
  coral: '#C23A2A', // warnings and danger, readable as small text
  coralBright: '#FF6B57', // over-budget on strong surfaces
  onCoral: '#FFFFFF',
  coralSoft: '#FCE9E5',
  greenSoft: '#E4F1E8',
  flame: '#AD4500', // streak numbers and text
  flameIcon: '#FF7A1A',
  flameSoft: '#FFE9D6',
  ice: '#2C8FD6',
  iceSoft: '#DDF1FF',
  warm: '#8A5A1A',
  warmSoft: '#FDF1C7',
};

const dark: typeof light = {
  bg: '#121210',
  card: '#1D1D19',
  ink: '#F2F0EA',
  sub: '#B3B1A9',
  faint: '#9A988F',
  line: '#2E2D28',
  chip: '#2A2924',
  accent: '#6FBF8E',
  onAccent: '#0F1F16',
  lime: '#C8F169',
  onLime: '#15150F',
  strong: '#3A3933',
  onStrong: '#FFFFFF',
  coral: '#F2806E',
  coralBright: '#FF7B68',
  onCoral: '#1F0B07',
  coralSoft: '#3A1F1A',
  greenSoft: '#1C2E24',
  flame: '#FF9A52',
  flameIcon: '#FF8A3D',
  flameSoft: '#3A2414',
  ice: '#7CC4F5',
  iceSoft: '#15293A',
  warm: '#E8C27A',
  warmSoft: '#36301A',
};

/** Follows the phone's light or dark setting when the app starts. */
export const scheme = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
export const colors = scheme === 'dark' ? dark : light;

export const radius = { sm: 12, md: 18, lg: 26, pill: 999 };
export const space = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 };

export const type = {
  title: { fontSize: 28, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.3 },
  body: { fontSize: 16, color: colors.ink },
  sub: { fontSize: 14, color: colors.sub },
  label: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: colors.sub,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
};
