import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  testPrefix,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testPrefix?: string;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={String(o.id)}
            testID={testPrefix ? `${testPrefix}-${o.id}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              haptic.select();
              onChange(o.id);
            }}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipText, on && { color: colors.onStrong }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A value with − and + buttons, for trying out amounts. */
export function Stepper({
  label,
  value,
  sub,
  onMinus,
  onPlus,
  minusDisabled,
  testID,
}: {
  label: string;
  value: string;
  sub?: string;
  onMinus: () => void;
  onPlus: () => void;
  minusDisabled?: boolean;
  testID?: string;
}) {
  const btn = (icon: 'remove' | 'add', onPress: () => void, disabled?: boolean, id?: string) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={`${icon === 'add' ? 'More' : 'Less'}: ${label}`}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [styles.stepBtn, disabled && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.92 }] }]}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
  return (
    <View style={styles.stepper} accessible={false}>
      {btn('remove', onMinus, minusDisabled, testID && `${testID}-minus`)}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={[type.sub, { fontSize: 13 }]} maxFontSizeMultiplier={1.3}>{label}</Text>
        <Text testID={testID} style={styles.stepValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
          {value}
        </Text>
        {sub ? <Text style={[type.sub, { fontSize: 12 }]} maxFontSizeMultiplier={1.3}>{sub}</Text> : null}
      </View>
      {btn('add', onPlus, false, testID && `${testID}-plus`)}
    </View>
  );
}

export function Bar({ value, color = colors.accent, height = 8 }: { value: number; color?: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: colors.chip, overflow: 'hidden' }}>
      <View style={{ height, width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color, borderRadius: height / 2 }} />
    </View>
  );
}

export function CheckRow({
  title,
  body,
  done,
  onPress,
  auto,
  last,
  testID,
}: {
  title: string;
  body?: string;
  done: boolean;
  onPress?: () => void;
  auto?: boolean;
  last?: boolean;
  testID?: string;
}) {
  const content = (
    <View style={[styles.row, !last && styles.border]}>
      <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={done ? colors.accent : colors.faint} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }, done && { color: colors.sub }]}>{title}</Text>
        {body ? <Text style={[type.sub, { fontSize: 13, marginTop: 2 }]}>{body}</Text> : null}
        {auto && done ? <Text style={styles.auto}>Done in the app</Text> : null}
      </View>
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      onPress={() => {
        haptic.select();
        onPress();
      }}
    >
      {content}
    </Pressable>
  );
}

export function Stat({ value, label, tone = colors.ink }: { value: string; label: string; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: tone }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
      <Text style={[type.sub, { fontSize: 12 }]} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}

export function Tip({ children, icon = 'bulb-outline' }: { children: React.ReactNode; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={styles.tip}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <Text style={[type.sub, { flex: 1, color: colors.ink, lineHeight: 20 }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 44, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: 12, alignItems: 'flex-start' },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  auto: { fontSize: 12, fontWeight: '700', color: colors.accent, marginTop: 2 },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: space.sm, alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tip: { flexDirection: 'row', gap: space.sm, backgroundColor: colors.greenSoft, borderRadius: radius.md, padding: space.md },
});
