import { router } from 'expo-router';
import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { c, radius, serif, space } from '../theme';

export function Display({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.display, style]} />;
}
export function H2({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.h2, style]} />;
}
export function Body({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.body, style]} />;
}
export function Small({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.small, style]} />;
}
const logo = require('../../assets/nyoni-logo.png');

/** The Nyoni Couture logo, top-left on the main tabs. */
export function Logo({ width = 104 }: { width?: number }) {
  return <Image source={logo} accessibilityRole="image" accessibilityLabel="Nyoni Couture" style={{ width, height: width * (537 / 938), marginLeft: -4 }} resizeMode="contain" />;
}

export function Eyebrow({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.eyebrow, style]} />;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        kind === 'primary' && s.btnPrimary,
        kind === 'secondary' && s.btnSecondary,
        kind === 'danger' && s.btnSecondary,
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.75 },
        style,
      ]}>
      <Text
        style={[
          s.btnLabel,
          kind === 'primary' && { color: c.night },
          kind === 'ghost' && { fontWeight: '500', color: c.body },
          kind === 'danger' && { color: c.danger },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.seg} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[s.segItem, on && s.segOn]}>
            <Text style={[s.segLabel, on && { color: c.night }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function BackButton({ light }: { light?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={s.back}>
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path d="M15 5l-7 7 7 7" stroke={light ? '#fff' : c.ink} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

/** Page shell: safe areas, optional back button and step label, scrolling body, pinned footer. */
export function Screen({
  children,
  footer,
  back,
  step,
  scroll = true,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  back?: boolean;
  step?: string;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const Bodywrap: any = scroll ? ScrollView : View;
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      {(back || step) && (
        <View style={s.topbar}>
          {back ? <BackButton /> : <View style={{ width: 44 }} />}
          {step ? <Small>{step}</Small> : null}
          <View style={{ width: 44 }} />
        </View>
      )}
      <Bodywrap
        style={{ flex: 1 }}
        {...(scroll
          ? {
              contentContainerStyle: s.content,
              keyboardShouldPersistTaps: 'handled',
              showsVerticalScrollIndicator: false,
            }
          : { style: [{ flex: 1 }, s.content] })}>
        {children}
      </Bodywrap>
      {footer ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>{footer}</View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.paper },
  topbar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xl,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
    backgroundColor: c.paper,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  display: { fontFamily: serif, fontSize: 36, lineHeight: 42, color: c.ink, letterSpacing: -0.3 },
  h2: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
  body: { fontSize: 16, lineHeight: 23, color: c.body },
  small: { fontSize: 13, lineHeight: 18, color: c.muted },
  eyebrow: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: c.muted,
  },
  btn: {
    minHeight: 54,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  btnPrimary: { backgroundColor: c.gold },
  btnSecondary: { borderWidth: 1.5, borderColor: c.ink },
  btnLabel: { fontSize: 16, fontWeight: '600', color: c.ink },
  card: {
    backgroundColor: c.card,
    borderRadius: radius.md,
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  seg: {
    flexDirection: 'row',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.pill,
    padding: 3,
  },
  segItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segOn: { backgroundColor: c.gold },
  segLabel: { fontSize: 14, fontWeight: '600', color: c.body },
});
