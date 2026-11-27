import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, computeBudget, diffDays, Expense, fmt, parseCents, startOfDay } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { useStore } from '../store';
import { colors, radius, space } from '../theme';
import { applyKey, Keypad } from './Keypad';
import { Button, SheetHeader, success, tap } from './ui';

export function AddExpenseSheet({
  visible,
  editing,
  onClose,
}: {
  visible: boolean;
  editing: Expense | null;
  onClose: () => void;
}) {
  const { state, addExpense, updateExpense, deleteExpense } = useStore();
  const currency = state.settings.currency;
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(state.settings.lastCategory);
  const [note, setNote] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const [first, setFirst] = useState(state.settings.lastCategory);

  useEffect(() => {
    if (!visible) return;
    if (editing) {
      setAmount((editing.amountCents / 100).toFixed(2).replace(/\.00$/, ''));
      setCategory(editing.category);
      setNote(editing.note);
      setDaysAgo(Math.max(0, diffDays(new Date(editing.ts), new Date())));
      setFirst(editing.category);
    } else {
      setAmount('');
      setCategory(state.settings.lastCategory);
      setNote('');
      setDaysAgo(0);
      setFirst(state.settings.lastCategory);
    }
    // Only re-seed when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editing]);

  const cents = parseCents(amount);
  const preview = useMemo(() => {
    const b = computeBudget(state);
    const already = editing && diffDays(new Date(editing.ts), new Date()) === 0 ? editing.amountCents : 0;
    return b.leftToday + already - (daysAgo === 0 ? cents : 0);
  }, [state, editing, cents, daysAgo]);

  const save = () => {
    if (cents <= 0) return;
    const ts =
      daysAgo === 0
        ? editing && diffDays(new Date(editing.ts), new Date()) === 0
          ? editing.ts
          : Date.now()
        : addDays(startOfDay(new Date()), -daysAgo).getTime() + 12 * 3600000;
    if (editing) updateExpense({ ...editing, amountCents: cents, category, note: note.trim(), ts });
    else addExpense({ amountCents: cents, category, note: note.trim(), ts });
    success();
    onClose();
  };

  const dayOptions = editing && daysAgo > 1 ? [0, 1, daysAgo] : [0, 1];
  const dayName = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.wrap} edges={['bottom', 'top']}>
        <SheetHeader
          title={editing ? 'Edit expense' : 'Add expense'}
          onClose={onClose}
          right={
            editing ? (
              <Pressable
                testID="delete-expense"
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Delete expense"
                onPress={() => {
                  deleteExpense(editing.id);
                  onClose();
                }}
              >
                <Ionicons name="trash-outline" size={22} color={colors.coral} />
              </Pressable>
            ) : null
          }
        />

        <View style={styles.amountBlock}>
          <View style={styles.dayToggle}>
            {dayOptions.map((n) => (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityState={{ selected: daysAgo === n }}
                onPress={() => {
                  tap();
                  setDaysAgo(n);
                }}
                style={[styles.dayChip, daysAgo === n && styles.dayChipOn]}
              >
                <Text style={[styles.dayChipText, daysAgo === n && { color: '#fff' }]}>{dayName(n)}</Text>
              </Pressable>
            ))}
          </View>
          <Text testID="amount" style={[styles.amount, !amount && { color: colors.faint }]} numberOfLines={1} adjustsFontSizeToFit>
            <Text style={styles.amountCurrency}>{currency}</Text>
            {amount || '0'}
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Add a note (optional)"
            placeholderTextColor={colors.faint}
            accessibilityLabel="Note"
            maxLength={60}
            returnKeyType="done"
            style={styles.note}
          />
        </View>

        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cats}
            keyboardShouldPersistTaps="handled"
          >
            {[...CATEGORIES.filter((c) => c.id === first), ...CATEGORIES.filter((c) => c.id !== first)].map((c) => {
              const on = c.id === category;
              return (
                <Pressable
                  key={c.id}
                  testID={`cat-${c.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={c.label}
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    tap();
                    setCategory(c.id);
                  }}
                  style={[styles.cat, on && { backgroundColor: c.color, borderColor: c.color }]}
                >
                  <Ionicons name={c.icon} size={16} color={on ? '#fff' : c.color} />
                  <Text style={[styles.catText, on && { color: '#fff' }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.bottom}>
          <Keypad onKey={(k) => setAmount((v) => applyKey(v, k))} />
          <Button testID="save-expense" title={editing ? 'Save changes' : 'Add expense'} disabled={cents <= 0} onPress={save} />
          <Text style={[styles.preview, preview < 0 && { color: colors.coral }]}>
            {preview >= 0
              ? `Leaves ${fmt(preview, currency)} for today`
              : `${fmt(-preview, currency)} over today's number`}
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  amountBlock: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, minHeight: 150 },
  dayToggle: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 3 },
  dayChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill },
  dayChipOn: { backgroundColor: colors.ink },
  dayChipText: { fontSize: 13, fontWeight: '700', color: colors.sub },
  amount: {
    fontSize: 68,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -2,
    marginTop: space.sm,
    fontVariant: ['tabular-nums'],
  },
  amountCurrency: { fontSize: 36, color: colors.sub },
  note: { fontSize: 16, color: colors.ink, textAlign: 'center', paddingVertical: 8, alignSelf: 'stretch' },
  cats: { paddingHorizontal: space.md, gap: 8, paddingVertical: space.sm },
  cat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  catText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  bottom: { paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.sm },
  preview: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: colors.sub },
});
