import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, daysInMonth, nextPaydays, ordinal, PaySchedule, shortDate, startOfDay } from '../lib/budget';
import { IconName } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';
import { CalendarPicker, isBiweeklyFrom } from './CalendarPicker';
import { Label, tap } from './ui';

export const CURRENCIES = ['$', '€', '£', '¥', '₹', 'kr', 'R$', 'A$', 'C$'];

export function CurrencyPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Label>Currency</Label>
      <View style={styles.wrap}>
        {CURRENCIES.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={`Currency ${c}`}
            accessibilityState={{ selected: value === c }}
            onPress={() => {
              tap();
              onChange(c);
            }}
            style={[styles.cell, { minWidth: 52 }, value === c && styles.on]}
          >
            <Text style={[styles.text, value === c && { color: colors.onStrong }]}>{c}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

type Option = { id: PaySchedule['kind']; title: string; subtitle: string; icon: IconName };
const OPTIONS: Option[] = [
  { id: 'biweekly', title: 'Every other week', subtitle: 'Paid every two weeks on the same weekday', icon: 'repeat' },
  { id: 'semimonthly', title: 'Twice a month', subtitle: 'On the 15th and the last day of the month', icon: 'calendar-number' },
  { id: 'monthly', title: 'Once a month', subtitle: 'On the same date every month', icon: 'calendar' },
];

/** Upcoming Friday, used as a starting guess for a biweekly payday. */
const nextFriday = () => {
  const t = startOfDay(new Date());
  return addDays(t, ((5 - t.getDay() + 7) % 7) || 7);
};

export function PaySchedulePicker({ value, onChange }: { value: PaySchedule; onChange: (p: PaySchedule) => void }) {
  const today = startOfDay(new Date());
  const pick = (kind: PaySchedule['kind']) => {
    haptic.select();
    if (kind === value.kind) return;
    if (kind === 'biweekly') onChange({ kind, anchor: nextFriday().getTime() });
    else if (kind === 'monthly') onChange({ kind, day: 1 });
    else onChange({ kind });
  };
  const [next] = nextPaydays(today, value, 1);

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Label>How often are you paid?</Label>
        <View style={styles.group}>
          {OPTIONS.map((o, i) => {
            const on = o.id === value.kind;
            return (
              <Pressable
                key={o.id}
                testID={`pay-${o.id}`}
                accessibilityRole="radio"
                accessibilityLabel={o.title}
                accessibilityState={{ checked: on }}
                onPress={() => pick(o.id)}
                style={[styles.option, i < OPTIONS.length - 1 && styles.optionBorder]}
              >
                <Ionicons name={o.icon} size={20} color={on ? colors.ink : colors.sub} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, !on && { color: colors.sub }]}>{o.title}</Text>
                  <Text style={styles.optionSub}>{o.subtitle}</Text>
                </View>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.accent : colors.line} />
              </Pressable>
            );
          })}
        </View>
      </View>

      {value.kind === 'biweekly' ? (
        <View style={{ gap: space.xs }}>
          <Label>When is your next payday?</Label>
          <CalendarPicker
            testPrefix="pay-cal"
            selected={startOfDay(value.anchor) >= today ? new Date(value.anchor) : next}
            minDate={today}
            marked={isBiweeklyFrom(new Date(value.anchor))}
            onSelect={(d) => onChange({ kind: 'biweekly', anchor: d.getTime() })}
          />
          <Text style={styles.hint}>Highlighted days are the paydays after it, every two weeks.</Text>
        </View>
      ) : null}

      {value.kind === 'semimonthly' ? (
        <View style={{ gap: space.xs }}>
          <Label>Your paydays</Label>
          <CalendarPicker
            testPrefix="pay-cal"
            readOnly
            selected={next}
            marked={(d) => d.getDate() === 15 || d.getDate() === daysInMonth(d.getFullYear(), d.getMonth())}
          />
          <Text style={styles.hint}>
            Next payday {shortDate(next)}. If a payday lands on a weekend, keep it as is: the number works the same.
          </Text>
        </View>
      ) : null}

      {value.kind === 'monthly' ? (
        <View style={{ gap: space.xs }}>
          <Label>Which day are you paid?</Label>
          <CalendarPicker
            testPrefix="pay-cal"
            selected={value.day >= 31 ? null : next}
            minDate={today}
            marked={(d) =>
              value.day >= 31 ? d.getDate() === daysInMonth(d.getFullYear(), d.getMonth()) : false
            }
            onSelect={(d) => onChange({ kind: 'monthly', day: d.getDate() })}
          />
          <Pressable
            testID="pay-last-day"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: value.day >= 31 }}
            onPress={() => {
              haptic.select();
              onChange({ kind: 'monthly', day: value.day >= 31 ? 1 : 31 });
            }}
            style={[styles.toggle, value.day >= 31 && styles.toggleOn]}
          >
            <Ionicons name={value.day >= 31 ? 'checkbox' : 'square-outline'} size={20} color={value.day >= 31 ? colors.onStrong : colors.ink} />
            <Text style={[styles.text, value.day >= 31 && { color: colors.onStrong }]}>Paid on the last day of the month</Text>
          </Pressable>
          <Text style={styles.hint}>
            {value.day >= 31
              ? `Next payday ${shortDate(next)}.`
              : `Paid on the ${ordinal(value.day)} each month. Next payday ${shortDate(next)}.`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: {
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: { width: 42 },
  on: { backgroundColor: colors.strong, borderColor: colors.strong },
  text: { fontSize: 15, fontWeight: '600', color: colors.ink },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14 },
  optionBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  optionTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  optionSub: { ...type.sub, fontSize: 13, marginTop: 2 },
  hint: { ...type.sub, fontSize: 13, lineHeight: 18 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: space.md,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  toggleOn: { backgroundColor: colors.strong, borderColor: colors.strong },
});
