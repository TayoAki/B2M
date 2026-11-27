import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { fmt, fmtParts } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { Category, IconName } from '../lib/categories';
import { colors, radius, space, type } from '../theme';
import { Mascot, Mood } from './Mascot';

export const tap = haptic.select;

export function Card({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View testID={testID} style={[styles.card, style]}>
      {children}
    </View>
  );
}

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[type.label, style]} maxFontSizeMultiplier={1.4}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  style,
  testID,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const bg = variant === 'primary' ? colors.strong : variant === 'danger' ? colors.coral : 'transparent';
  const fg = variant === 'ghost' ? colors.ink : variant === 'danger' ? colors.onCoral : colors.onStrong;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        if (variant === 'danger') haptic.thud();
        else haptic.press();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        pressed && { transform: [{ scale: 0.97 }] },
        { backgroundColor: bg, opacity: disabled ? 0.35 : pressed ? 0.8 : 1 },
        variant === 'ghost' && { borderWidth: 1.5, borderColor: colors.line },
        style,
      ]}
    >
      <Text style={[styles.buttonText, { color: fg }]} maxFontSizeMultiplier={1.4}>
        {title}
      </Text>
    </Pressable>
  );
}

export function CategoryIcon({ category, size = 40 }: { category: Category; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: category.color + '22',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={category.icon} size={size * 0.48} color={category.color} />
    </View>
  );
}

export function IconCircle({ icon, color = colors.ink, size = 40 }: { icon: IconName; color?: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.chip,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon} size={size * 0.48} color={color} />
    </View>
  );
}

/** Big split money display: large whole number, smaller cents. */
export function Money({
  cents,
  currency,
  size = 56,
  color = colors.ink,
}: {
  cents: number;
  currency: string;
  size?: number;
  color?: string;
}) {
  const p = fmtParts(cents, currency);
  // Shrink long amounts so they stay inside rings and cards.
  const chars = p.whole.length + (p.frac ? 3 : 0) + p.currency.length;
  const s = chars > 8 ? Math.max(size * 0.45, (size * 8) / chars) : size;
  const label = fmt(cents, currency);
  return (
    <Text
      accessibilityLabel={label}
      numberOfLines={1}
      maxFontSizeMultiplier={1.25}
      style={{ color, fontSize: s, fontWeight: '800', letterSpacing: -s * 0.03, fontVariant: ['tabular-nums'] }}
    >
      {p.sign}
      {p.suffix ? null : <Text style={{ fontSize: s * 0.55, fontWeight: '700' }}>{p.currency}</Text>}
      {p.whole}
      {p.frac ? (
        <Text style={{ fontSize: s * 0.45, fontWeight: '700' }}>
          {p.dec}
          {p.frac}
        </Text>
      ) : null}
      {p.suffix ? <Text style={{ fontSize: s * 0.45, fontWeight: '700' }}> {p.currency}</Text> : null}
    </Text>
  );
}

const NUMERIC = ['numeric', 'decimal-pad', 'number-pad', 'phone-pad'];

export function Field({
  label,
  prefix,
  style,
  ...props
}: TextInputProps & { label?: string; prefix?: string }) {
  // iPhone number keyboards have no return key, so add a Done bar above them.
  const id = React.useId();
  const done = Platform.OS === 'ios' && NUMERIC.includes(props.keyboardType ?? '');
  return (
    <View style={{ gap: space.xs }}>
      {label ? <Label>{label}</Label> : null}
      <View style={styles.field}>
        {prefix ? (
          <Text style={styles.fieldPrefix} maxFontSizeMultiplier={1.4}>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          placeholderTextColor={colors.faint}
          accessibilityLabel={label}
          maxFontSizeMultiplier={1.4}
          inputAccessoryViewID={done ? id : undefined}
          style={[styles.fieldInput, style]}
          {...props}
        />
      </View>
      {done ? (
        <InputAccessoryView nativeID={id}>
          <View style={styles.doneBar}>
            <Pressable accessibilityRole="button" onPress={() => Keyboard.dismiss()} style={styles.doneBtn}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      ) : null}
    </View>
  );
}

export function SheetHeader({
  title,
  onClose,
  right,
}: {
  title: string;
  onClose: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sheetHeader}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.headerBtn}>
        <Ionicons name="close" size={26} color={colors.ink} />
      </Pressable>
      <Text style={styles.sheetTitle} maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.headerBtn, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

export function Row({
  icon,
  iconColor,
  title,
  subtitle,
  value,
  onPress,
  danger,
  last,
  testID,
}: {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
  testID?: string;
}) {
  const body = (
    <View style={[styles.row, !last && styles.rowBorder]}>
      {icon ? <Ionicons name={icon} size={20} color={danger ? colors.coral : (iconColor ?? colors.ink)} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, danger && { color: colors.coral }]}>{title}</Text>
        {subtitle ? <Text style={[type.sub, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={type.sub}>{value}</Text> : null}
      {onPress && !danger ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  );
}

export function Confirm({
  visible,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={styles.dialog}>
          <Text style={type.h2}>{title}</Text>
          <Text style={[type.sub, { marginTop: space.sm, lineHeight: 20 }]}>{message}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
            <Button title="Cancel" variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
            <Button title={confirmLabel} variant="danger" onPress={onConfirm} style={{ flex: 1 }} testID="confirm" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function EmptyState({ title, body, mood = 'happy' }: { title: string; body: string; mood?: Mood }) {
  return (
    <View style={styles.empty}>
      <Mascot size={120} mood={mood} />
      <Text style={[type.h2, { marginTop: space.sm, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.sub, { marginTop: space.xs, textAlign: 'center', lineHeight: 20 }]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md },
  button: {
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  buttonText: { fontSize: 17, fontWeight: '700' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: space.md,
    height: 58,
  },
  fieldPrefix: { fontSize: 20, fontWeight: '700', color: colors.sub, marginRight: 6 },
  fieldInput: { flex: 1, fontSize: 20, fontWeight: '600', color: colors.ink, height: '100%', minWidth: 0 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  headerBtn: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  doneBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    backgroundColor: colors.chip,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingHorizontal: space.sm,
  },
  doneBtn: { minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center' },
  doneText: { fontSize: 17, fontWeight: '700', color: colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(21,21,15,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  dialog: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
    width: '100%',
    maxWidth: 380,
  },
  empty: { alignItems: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg },
});
