// The dark-and-gold look used on the welcome screen and the scan steps.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { serif } from '../theme';

const logo = require('../../assets/nyoni-logo.png');

export const lux = {
  bg: '#141416',
  panel: '#1E1E21',
  field: '#232326',
  line: 'rgba(244,240,232,0.14)',
  gold: '#C9A96A',
  goldLight: '#E9D29B',
  goldDeep: '#9C7A3E',
  ink: '#0B0B0C',
  text: '#F4F0E8',
  muted: 'rgba(244,240,232,0.68)',
  warn: '#E8B36A',
};

/** Charcoal backdrop with a soft light from the top. */
function Backdrop() {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="lux-bg" cx="50%" cy="0%" r="90%">
          <Stop offset="0" stopColor="#2E2E32" />
          <Stop offset="1" stopColor={lux.bg} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill="url(#lux-bg)" />
    </Svg>
  );
}

function RoundButton({ label, icon, onPress }: { label: string; icon: 'back' | 'close'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={s.round}>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path
          d={icon === 'back' ? 'M14 6l-6 6 6 6M8.5 12H20' : 'M6 6l12 12M18 6L6 18'}
          stroke={lux.text}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function LuxScreen({
  children,
  footer,
  back = true,
  onClose,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  back?: boolean;
  onClose?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <Backdrop />
      <View style={s.top}>
        {back ? <RoundButton label="Back" icon="back" onPress={goBack} /> : <View style={s.slot} />}
        <Image source={logo} accessibilityLabel="Nyoni Couture" style={s.logo} resizeMode="contain" />
        {onClose ? <RoundButton label="Close" icon="close" onPress={onClose} /> : <View style={s.slot} />}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {footer ? <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>{footer}</View> : null}
    </View>
  );
}

export function LuxTitle({ children, size }: { children: React.ReactNode; size?: number }) {
  return (
    <Text accessibilityRole="header" style={[s.title, size ? { fontSize: size, lineHeight: size * 1.18 } : null]}>
      {children}
    </Text>
  );
}

export function LuxText({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[s.text, style]}>{children}</Text>;
}

export function LuxLabel({ children }: { children: React.ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

/** The gold call to action. icon: a chevron in a dark circle, or a camera. */
export function GoldButton({ label, onPress, disabled, icon = 'next' }: { label: string; onPress: () => void; disabled?: boolean; icon?: 'next' | 'camera' | 'none' }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.cta, disabled && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="lux-gold" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={lux.goldLight} />
            <Stop offset="0.55" stopColor={lux.gold} />
            <Stop offset="1" stopColor={lux.goldDeep} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#lux-gold)" />
      </Svg>
      <Text style={s.ctaText}>{label}</Text>
      {icon !== 'none' ? (
        <View style={s.ctaIcon}>
          <Svg width={18} height={18} viewBox="0 0 24 24">
            {icon === 'next' ? (
              <Path d="M10 6l6 6-6 6" stroke={lux.goldLight} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <Path d="M4 8.5A1.5 1.5 0 015.5 7h2l1.3-2h6.4l1.3 2h2A1.5 1.5 0 0120 8.5v9a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 17.5v-9zM12 16.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4z" fill={lux.goldLight} fillRule="evenodd" />
            )}
          </Svg>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A quiet text button for the line under the gold button. */
export function LuxLink({ label, onPress, underline }: { label: string; onPress: () => void; underline?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={s.link}>
      <Text style={[s.linkText, underline && s.linkGold]}>{label}</Text>
    </Pressable>
  );
}

/** Pill switch: the chosen option sits in a black pill with a gold edge. */
export function LuxSegmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[s.segItem, on && s.segOn]}>
            <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Number field with its unit on the right; the edge turns gold while typing. */
export function LuxField({ value, onChange, unit, label }: { value: string; onChange: (v: string) => void; unit: string; label: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[s.field, focus && s.fieldOn]}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, '').slice(0, 5))}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        keyboardType="decimal-pad"
        inputMode="decimal"
        returnKeyType="done"
        selectTextOnFocus
        selectionColor={lux.gold}
        style={s.input}
      />
      <Text style={s.unit}>{unit}</Text>
    </View>
  );
}

/** Page dots: which of `count` steps this is. */
export function LuxDots({ index, count }: { index: number; count: number }) {
  return (
    <View style={s.dots} accessibilityLabel={`Step ${index + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.dot, i === index && s.dotOn]} />
      ))}
    </View>
  );
}

/** Numbered steps joined by a thin gold line. */
export function LuxSteps({ items }: { items: [string, string][] }) {
  return (
    <View style={{ gap: 14 }}>
      {items.map(([title, text], i) => (
        <View key={title} style={s.stepRow}>
          <View style={s.stepRail}>
            <View style={s.badge}>
              <Text style={s.badgeText}>{i + 1}</Text>
            </View>
            {i < items.length - 1 ? <View style={s.rail} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.stepTitle}>{title}</Text>
            <Text style={s.stepText}>{text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Frosted glass card with a gold lock badge. */
export function GlassCard({ title, children, style }: { title: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.glass, style]}>
      <View style={s.lock}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path d="M7 10V8a5 5 0 0110 0v2h.5A1.5 1.5 0 0119 11.5v8a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19.5v-8A1.5 1.5 0 016.5 10H7zm2 0h6V8a3 3 0 00-6 0v2zm3 4a1.5 1.5 0 00-.8 2.8V18h1.6v-1.2A1.5 1.5 0 0012 14z" fill={lux.ink} />
        </Svg>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.glassTitle}>{title}</Text>
        <Text style={s.glassText}>{children}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lux.bg },
  top: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  slot: { width: 40 },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: lux.line, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 96, height: 52 },
  content: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 32, width: '100%', maxWidth: 560, alignSelf: 'center' },
  footer: { paddingHorizontal: 24, paddingTop: 14, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: lux.line, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontFamily: serif, fontSize: 34, lineHeight: 40, color: lux.text },
  text: { fontSize: 15, lineHeight: 21, color: lux.muted, marginTop: 8 },
  label: { fontSize: 15, fontWeight: '600', color: lux.text, marginTop: 22, marginBottom: 8 },
  cta: { minHeight: 54, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 56 },
  ctaText: { color: lux.ink, fontSize: 17, fontWeight: '700' },
  ctaIcon: { position: 'absolute', right: 8, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(11,11,12,0.82)', alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  linkText: { color: lux.muted, fontSize: 15 },
  linkGold: { color: lux.gold, textDecorationLine: 'underline' },
  seg: { flexDirection: 'row', backgroundColor: lux.field, borderRadius: 24, padding: 4, borderWidth: 1, borderColor: lux.line },
  segItem: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segOn: { backgroundColor: lux.ink, borderColor: lux.gold },
  segText: { color: lux.muted, fontSize: 15 },
  segTextOn: { color: lux.text, fontWeight: '700' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: lux.field, borderRadius: 12, borderWidth: 1, borderColor: lux.line, paddingHorizontal: 16, minHeight: 56 },
  fieldOn: { borderColor: lux.gold, shadowColor: lux.gold, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  input: { flex: 1, fontSize: 21, color: lux.text, paddingVertical: 10, minWidth: 0, outlineStyle: 'none' } as object,
  unit: { fontSize: 15, color: lux.muted, marginLeft: 8 },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 28 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(244,240,232,0.25)' },
  dotOn: { backgroundColor: lux.gold },
  stepRow: { flexDirection: 'row', gap: 14 },
  stepRail: { alignItems: 'center', width: 28 },
  badge: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: lux.gold, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: lux.gold, fontSize: 14, fontWeight: '600' },
  rail: { flex: 1, width: 1, backgroundColor: 'rgba(201,169,106,0.45)', marginTop: 4, marginBottom: -10 },
  stepTitle: { color: lux.text, fontSize: 17, fontWeight: '600' },
  stepText: { color: lux.muted, fontSize: 14, lineHeight: 20, marginTop: 2 },
  glass: { flexDirection: 'row', gap: 14, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  lock: { width: 40, height: 40, borderRadius: 20, backgroundColor: lux.gold, alignItems: 'center', justifyContent: 'center' },
  glassTitle: { color: lux.text, fontSize: 17, fontWeight: '600' },
  glassText: { color: lux.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
});
