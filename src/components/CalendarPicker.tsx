import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, daysInMonth, sameDay, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { colors, radius, space } from '../theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Month calendar. Tap a day to select it. `marked` highlights other days softly,
 * for example the paydays that follow the one you picked.
 */
export function CalendarPicker({
  selected,
  onSelect,
  marked,
  minDate,
  maxDate,
  readOnly,
  testPrefix = 'cal',
}: {
  selected: Date | null;
  onSelect?: (d: Date) => void;
  marked?: (d: Date) => boolean;
  minDate?: Date;
  maxDate?: Date;
  readOnly?: boolean;
  testPrefix?: string;
}) {
  const base = selected ?? new Date();
  const [month, setMonth] = useState(() => new Date(base.getFullYear(), base.getMonth(), 1));
  const today = startOfDay(new Date());
  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const count = daysInMonth(y, m);
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => new Date(y, m, i + 1)),
  ];
  while (cells.length % 7) cells.push(null);

  const step = (n: number) => {
    haptic.select();
    setMonth(new Date(y, m + n, 1));
  };
  const canBack = !minDate || new Date(y, m, 1) > startOfDay(minDate);
  const canForward = !maxDate || new Date(y, m + 1, 1) <= startOfDay(maxDate);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.month}>
          {MONTHS[m]} {y}
        </Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Pressable
            testID={`${testPrefix}-prev`}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            disabled={!canBack}
            onPress={() => step(-1)}
            hitSlop={8}
            style={[styles.nav, !canBack && { opacity: 0.3 }]}
          >
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
          <Pressable
            testID={`${testPrefix}-next`}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            disabled={!canForward}
            onPress={() => step(1)}
            hitSlop={8}
            style={[styles.nav, !canForward && { opacity: 0.3 }]}
          >
            <Ionicons name="chevron-forward" size={20} color={colors.ink} />
          </Pressable>
        </View>
      </View>
      <View style={styles.row}>
        {WEEK.map((w, i) => (
          <Text key={i} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={styles.row}>
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={styles.cell} />;
            const on = !!selected && sameDay(d, selected);
            const mark = !on && !!marked?.(d);
            const isToday = sameDay(d, today);
            const disabled = readOnly || (!!minDate && d < startOfDay(minDate)) || (!!maxDate && d > startOfDay(maxDate));
            return (
              <Pressable
                key={i}
                testID={`${testPrefix}-${dateKey(d)}`}
                accessibilityRole="button"
                accessibilityLabel={d.toDateString()}
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                onPress={() => {
                  haptic.select();
                  onSelect?.(d);
                }}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.day,
                    mark && { backgroundColor: colors.lime },
                    isToday && !on && !mark && { borderWidth: 1.5, borderColor: colors.line },
                    on && { backgroundColor: colors.strong },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      disabled && !mark && !on && { color: readOnly ? colors.ink : colors.faint },
                      on && { color: colors.onStrong, fontWeight: '800' },
                      mark && !on && { fontWeight: '800', color: colors.onLime },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Every 14 days from an anchor, in either direction. */
export const isBiweeklyFrom = (anchor: Date) => (d: Date) => {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(anchor).getTime()) / 86400000);
  return diff % 14 === 0;
};
export const addWeeks = (d: Date, n: number) => addDays(d, n * 7);

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xs },
  month: { fontSize: 17, fontWeight: '700', color: colors.ink },
  nav: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.faint, paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  day: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
});
