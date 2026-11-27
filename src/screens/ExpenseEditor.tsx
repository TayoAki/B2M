import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { applyKey, Keypad } from '../components/Keypad';
import { NATIVE, useAnimatedValue } from '../components/motion';
import { Button, Confirm, SheetHeader, tap } from '../components/ui';
import { CalendarPicker } from '../components/CalendarPicker';
import { useDiscardGuard } from '../components/RouteSheet';
import { addDays, computeBudget, diffDays, fmt, parseCents, shortDate, startOfDay, uid } from '../lib/budget';
import { CATEGORIES, categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space } from '../theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function ExpenseEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state, addExpense, updateExpense, deleteExpense, updateWishlist } = useStore();
  const currency = state.settings.currency;
  const editing = useMemo(() => state.expenses.find((e) => e.id === id) ?? null, [state.expenses, id]);
  const seeded = useRef(false);
  const pop = useAnimatedValue(1);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(state.settings.lastCategory);
  const [note, setNote] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const [picking, setPicking] = useState(false);
  const [confirmBig, setConfirmBig] = useState(false);
  const [first, setFirst] = useState(state.settings.lastCategory);

  useEffect(() => {
    if (seeded.current || !editing) return;
    seeded.current = true;
    setAmount((editing.amountCents / 100).toFixed(2).replace(/\.00$/, ''));
    setCategory(editing.category);
    setNote(editing.note);
    setDaysAgo(Math.max(0, diffDays(new Date(editing.ts), new Date())));
    setFirst(editing.category);
  }, [editing]);

  const cents = parseCents(amount);
  // Editing an existing expense starts from its saved values; a new one starts empty.
  const dirty = editing
    ? cents !== editing.amountCents || category !== editing.category || note.trim() !== editing.note
    : cents > 0 || note.trim().length > 0;
  const { requestClose, guard } = useDiscardGuard(dirty);
  const preview = useMemo(() => {
    const b = computeBudget(state);
    const already = editing && diffDays(new Date(editing.ts), new Date()) === 0 ? editing.amountCents : 0;
    return b.leftToday + already - (daysAgo === 0 ? cents : 0);
  }, [state, editing, cents, daysAgo]);

  // A much bigger amount than usual is more often a typo than a purchase; ask first.
  const usual = Math.max(computeBudget(state).allowanceToday, 1);
  const looksBig = !editing && (cents >= 1000000 || (cents >= 50000 && cents > usual * 5));
  const trySave = () => (looksBig ? setConfirmBig(true) : save());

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
    if (preview < 0) haptic.warning();
    else haptic.success();
    close();
  };

  const onKey = (k: string) => {
    setAmount((v) => applyKey(v, k));
    pop.setValue(1.07);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 220, useNativeDriver: NATIVE }).start();
  };

  const dayOptions = daysAgo > 1 ? [0, 1, daysAgo] : [0, 1, -1];
  const dayName = (n: number) =>
    n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n === -1 ? 'Earlier' : shortDate(addDays(startOfDay(new Date()), -n));

  return (
      <SafeAreaView style={styles.wrap} edges={['bottom', 'top']}>
        <SheetHeader
          title={editing ? 'Edit expense' : 'Add expense'}
          onClose={requestClose}
          right={
            editing ? (
              <Pressable
                testID="delete-expense"
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Delete expense"
                onPress={() => {
                  haptic.thud();
                  deleteExpense(editing.id);
                  close();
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
                testID={`day-${n === -1 ? 'earlier' : n}`}
                onPress={() => {
                  tap();
                  if (n === -1 || n > 1) setPicking(true);
                  else setDaysAgo(n);
                }}
                style={[styles.dayChip, daysAgo === n && styles.dayChipOn]}
              >
                <Text style={[styles.dayChipText, daysAgo === n && { color: colors.onStrong }]}>{dayName(n)}</Text>
              </Pressable>
            ))}
          </View>
          {picking ? (
            <View style={styles.calendar}>
              <CalendarPicker
                testPrefix="exp-cal"
                selected={addDays(startOfDay(new Date()), -daysAgo)}
                maxDate={new Date()}
                onSelect={(d) => {
                  setDaysAgo(Math.max(0, diffDays(d, new Date())));
                  setPicking(false);
                }}
              />
            </View>
          ) : null}
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            <Text testID="amount" style={[styles.amount, !amount && { color: colors.faint }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
              <Text style={styles.amountCurrency}>{currency}</Text>
              {amount || '0'}
            </Text>
          </Animated.View>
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
                  <Ionicons name={c.icon} size={16} color={on ? colors.onStrong : c.color} />
                  <Text style={[styles.catText, on && { color: colors.onStrong }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.bottom}>
          <Keypad onKey={onKey} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!editing ? (
              <Button
                testID="wait-instead"
                title="Wait 48h"
                variant="ghost"
                disabled={cents <= 0}
                style={{ paddingHorizontal: 18 }}
                onPress={() => {
                  updateWishlist((l) => [
                    ...l,
                    {
                      id: uid(),
                      name: note.trim() || categoryById(category).label,
                      amountCents: cents,
                      category,
                      addedAt: Date.now(),
                      waitHours: 48,
                      status: 'waiting',
                    },
                  ]);
                  haptic.success();
                  router.replace('/wait');
                }}
              />
            ) : null}
            <Button
              testID="save-expense"
              title={editing ? 'Save changes' : 'Add expense'}
              disabled={cents <= 0}
              onPress={trySave}
              style={{ flex: 1 }}
            />
          </View>
          <Text style={[styles.preview, preview < 0 && { color: colors.coral }]}>
            {preview >= 0
              ? `Leaves ${fmt(preview, currency)} for today`
              : `${fmt(-preview, currency)} over today's number`}
          </Text>
        </View>
      <Confirm
        visible={confirmBig}
        title={`Add ${fmt(cents, currency)}?`}
        message="That is a lot more than you usually spend in a day. Check for an extra zero before adding it."
        confirmLabel="Add it"
        onCancel={() => setConfirmBig(false)}
        onConfirm={() => {
          setConfirmBig(false);
          save();
        }}
      />
      {guard}
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  calendar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, borderWidth: 1.5, borderColor: colors.line, borderRadius: 26, backgroundColor: colors.card },
  amountBlock: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, minHeight: 150 },
  dayToggle: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 2 },
  dayChip: { paddingHorizontal: 16, minHeight: 40, justifyContent: 'center', borderRadius: radius.pill },
  dayChipOn: { backgroundColor: colors.strong },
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
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  catText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  bottom: { paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.sm },
  preview: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: colors.sub },
});
