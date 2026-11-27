export const colors = {
  bg: '#F5F3EE',
  card: '#FFFFFF',
  ink: '#15150F',
  sub: '#6B6A63',
  faint: '#A3A199',
  line: '#E8E5DD',
  chip: '#ECE9E1',
  accent: '#2F6B4F',
  lime: '#C8F169',
  coral: '#E8543E',
  coralSoft: '#FCE9E5',
  greenSoft: '#E4F1E8',
};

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
