import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { c } from '../theme';

type P = { size?: number; color?: string; filled?: boolean };

export function HeartIcon({ size = 22, color = c.ink, filled }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"
        stroke={color}
        strokeWidth={1.8}
        fill={filled ? color : 'none'}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function BagIcon({ size = 22, color = c.ink }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 8h14l-1 12.5H6L5 8z" stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" />
      <Path d="M9 8V6.5a3 3 0 016 0V8" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

export function BellIcon({ size = 22, color = c.ink }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15l1.5-2z" stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" />
      <Path d="M10 20.5a2 2 0 004 0" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

export function CalendarIcon({ size = 22, color = c.ink }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4.5 6.5h15v13h-15z" stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" />
      <Path d="M4.5 10.5h15M8.5 4v4M15.5 4v4" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** A round header button with an optional count or dot. */
export function IconButton({ label, href, onPress, children, count, dot }: { label: string; href?: string; onPress?: () => void; children: React.ReactNode; count?: number; dot?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count}` : dot ? `${label}, new` : label}
      hitSlop={6}
      onPress={onPress ?? (() => href && router.push(href as never))}
      style={({ pressed }) => [s.btn, pressed && { opacity: 0.6 }]}>
      {children}
      {count ? (
        <View style={s.count}>
          <Text style={s.countText}>{count}</Text>
        </View>
      ) : dot ? (
        <View style={s.dot} />
      ) : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  countText: { fontSize: 11, fontWeight: '800', color: c.ink },
  dot: { position: 'absolute', top: 10, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: c.gold, borderWidth: 1.5, borderColor: c.paper },
});
