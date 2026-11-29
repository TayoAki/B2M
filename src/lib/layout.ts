import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/** Desktop browsers: a sidebar instead of the bottom bar, wider pages, sheets as centered panels. */
export const WIDE = 1000;

export function useWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= WIDE;
}

/** A tab page's content: full width on phones, a centered column on desktop. */
export function usePage(maxWidth = 860): ViewStyle | null {
  const wide = useWide();
  return wide ? { width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: 32, paddingTop: 32 } : null;
}
