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
import { QuickAdds } from '../components/QuickAdds';
import { tripOn, tripSummary } from '../lib/trips';
import { addEvent } from '../lib/household';
import { householdView } from '../lib/householdData';
import { addDays, computeBudget, fundBalance, diffDays, fmt, parseCents, shortDate, startOfDay, uid } from '../lib/budget';
import { activeCategories, categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { guessCategory } from '../lib/guess';
import { useStore } from '../store';
import { colors, radius, space } from '../theme';

/** A category from a link: its id, or its name ("Eating out", "groceries"). */
function pickCategory(v?: string) {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  return activeCategories().find((c) => c.id === s || c.label.toLowerCase() === s)?.id ?? null;
}

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function ExpenseEditor() {
  // Links and Shortcuts can fill the sheet: leftover://expense?amount=12&category=food&note=Lunch
  const { id, shared: sharedParam, amount: amountParam, category: categoryParam, note: noteParam } = useLocalSearchParams<{
    id?: string;
    shared?: string;
    amount?: string;
    category?: string;
    note?: string;
  }>();
  const { state, addExpense, updateExpense, deleteExpense, updateWishlist, updateHousehold, updateSettings } = useStore();
  const currency = state.settings.currency;
  const editing = useMemo(() => state.expenses.find((e) => e.id === id) ?? null, [state.expenses, id]);
  const seeded = useRef(false);
  const pop = useAnimatedValue(1);
  const [amount, setAmount] = useState(() => (amountParam && parseCents(amountParam) > 0 ? (parseCents(amountParam) / 100).toFixed(2).replace(/\.00$/, '') : ''));
  const [category, setCategory] = useState(() => pickCategory(categoryParam) ?? state.settings.lastCategory);
  const [note, setNoteRaw] = useState((noteParam ?? '').slice(0, 60));
  // Until a category is picked by hand, the note chooses it: "lunch" is Eating out, "uber" Transport.
  const pickedCategory = useRef(!!categoryParam || !!id);
  const setNote = (t: string) => {
    setNoteRaw(t);
    if (pickedCategory.current) return;
    const g = guessCategory(t, state);
    if (g) setCategory(g);
  };
  const [daysAgo, setDaysAgo] = useState(0);
  const [picking, setPicking] = useState(false);
  const [confirmBig, setConfirmBig] = useState(false);
  const [saveQuick, setSaveQuick] = useState(false);
  const [first, setFirst] = useState(state.settings.lastCategory);

  useEffect(() => {
    if (seeded.current || !editing) return;
    seeded.current = true;
    setAmount((editing.amountCents / 100).toFixed(2).replace(/\.00$/, ''));
    setCategory(editing.category);
    setNoteRaw(editing.note);
    setDaysAgo(Math.max(0, diffDays(new Date(editing.ts), new Date())));
    setFirst(editing.category);
  }, [editing]);

  const cents = parseCents(amount);
  const cats = activeCategories();
  // Spending on a day you are travelling goes to that trip's budget, unless you say otherwise.
  const trip = tripOn(state, addDays(startOfDay(new Date()), -daysAgo));
  const [tripChoice, setTripChoice] = useState<boolean | null>(null);
  const forTrip = tripChoice ?? (editing ? !!editing.tripId : true);
  // Shared with your partner: only for new spending, when you budget together.
  const household = !editing && state.household ? householdView(state.household) : null;
  const [shared, setShared] = useState(sharedParam === '1');
  const [paidByMe, setPaidByMe] = useState(true);
  const isShared = !!household && shared;
  // Paying for something you saved up for: it comes out of that fund instead of today.
  const openFunds = state.funds.filter((f) => !f.closedAt);
  const [fundId, setFundId] = useState<string | null>(null);
  const [pickingFund, setPickingFund] = useState(false);
  const chosenFundId = fundId ?? editing?.fundId ?? null;
  const fund = !isShared ? (openFunds.find((f) => f.id === chosenFundId) ?? state.funds.find((f) => f.id === chosenFundId) ?? null) : null;
  const fundLeft = fund ? fundBalance(state, fund).balance + (editing?.fundId === fund.id ? editing.amountCents : 0) - cents : 0;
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

  const tripLeft = trip ? tripSummary(state, trip).left + (editing?.tripId === trip.id ? editing.amountCents : 0) - cents : 0;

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
          : new Date().getTime()
        : addDays(startOfDay(new Date()), -daysAgo).getTime() + 12 * 3600000;
    if (saveQuick && !editing) {
      const label = note.trim() || categoryById(category).label;
      updateSettings({ quickAdds: [...(state.settings.quickAdds ?? []), { id: uid(), label, amountCents: cents, category, note: note.trim() }].slice(-8) });
    }
    const tripId = !fund && trip && forTrip ? trip.id : undefined;
    const fundIdToSave = fund ? fund.id : undefined;
    if (isShared && state.household) {
      const h = state.household;
      updateHousehold((x) =>
        x
          ? addEvent(x, { k: 'expense', id: uid(), amountCents: cents, category, note: note.trim(), ts, paidBy: paidByMe ? h.me : (household!.partnerId ?? h.me), split: 50 } as never)
          : x,
      );
      haptic.success();
      close();
      return;
    }
    if (editing) updateExpense({ ...editing, amountCents: cents, category, note: note.trim(), ts, tripId, fundId: fundIdToSave });
    else addExpense({ amountCents: cents, category, note: note.trim(), ts, tripId, fundId: fundIdToSave });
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
          {household ? (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: space.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Pressable
                testID="shared-toggle"
                accessibilityRole="switch"
                accessibilityState={{ checked: shared }}
                onPress={() => {
                  tap();
                  setShared(!shared);
                }}
                style={[styles.tripChip, { marginTop: 0 }, shared && styles.tripChipOn]}
              >
                <Ionicons name="people" size={14} color={shared ? colors.onLime : colors.sub} />
                <Text style={[styles.tripText, shared && { color: colors.onLime }]}>
                  {shared ? `Shared with ${household.partnerName ?? 'your partner'}` : 'Shared?'}
                </Text>
              </Pressable>
              {shared && household.partnerId ? (
                <Pressable
                  testID="shared-payer"
                  accessibilityRole="button"
                  onPress={() => {
                    tap();
                    setPaidByMe(!paidByMe);
                  }}
                  style={[styles.tripChip, { marginTop: 0 }]}
                >
                  <Text style={styles.tripText}>{paidByMe ? 'I paid' : `${household.partnerName} paid`} · half each</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {openFunds.length && !isShared ? (
            <View style={{ alignItems: 'center', gap: 6, marginTop: space.sm }}>
              <Pressable
                testID="from-fund"
                accessibilityRole="button"
                accessibilityLabel={fund ? `From ${fund.name}` : 'From a fund'}
                onPress={() => {
                  tap();
                  if (fund) {
                    setFundId('');
                    setPickingFund(false);
                  } else setPickingFund(!pickingFund);
                }}
                style={[styles.tripChip, { marginTop: 0 }, fund && styles.tripChipOn]}
              >
                <Ionicons name="layers" size={14} color={fund ? colors.onLime : colors.sub} />
                <Text style={[styles.tripText, fund && { color: colors.onLime }]}>{fund ? `From ${fund.name}` : 'From a fund?'}</Text>
              </Pressable>
              {pickingFund && !fund ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                  {openFunds.map((f) => (
                    <Pressable
                      key={f.id}
                      testID={`pick-fund-${f.name}`}
                      accessibilityRole="button"
                      onPress={() => {
                        tap();
                        setFundId(f.id);
                        setPickingFund(false);
                      }}
                      style={[styles.tripChip, { marginTop: 0 }]}
                    >
                      <Text style={styles.tripText}>{f.name}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
          {trip && !isShared && !fund ? (
            <Pressable
              testID="for-trip"
              accessibilityRole="switch"
              accessibilityState={{ checked: forTrip }}
              accessibilityLabel={`For ${trip.name}`}
              onPress={() => {
                tap();
                setTripChoice(!forTrip);
              }}
              style={[styles.tripChip, forTrip && styles.tripChipOn]}
            >
              <Ionicons name="airplane" size={14} color={forTrip ? colors.onLime : colors.sub} />
              <Text style={[styles.tripText, forTrip && { color: colors.onLime }]}>
                {forTrip ? `From your ${trip.name} budget` : `Not for ${trip.name}`}
              </Text>
            </Pressable>
          ) : null}
          {!editing ? (
            <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
              <QuickAdds
                title=""
                onPick={(q) => {
                  setAmount((q.amountCents / 100).toFixed(2).replace(/\.00$/, ''));
                  pickedCategory.current = true;
                  setCategory(q.category);
                  setNoteRaw(q.note);
                }}
              />
            </View>
          ) : null}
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
          {!editing && cents > 0 ? (
            <Pressable
              testID="save-quick"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: saveQuick }}
              onPress={() => {
                tap();
                setSaveQuick(!saveQuick);
              }}
              style={styles.quickToggle}
            >
              <Ionicons name={saveQuick ? 'star' : 'star-outline'} size={16} color={saveQuick ? colors.flameIcon : colors.sub} />
              <Text style={[styles.tripText, saveQuick && { color: colors.ink }]}>{saveQuick ? 'Saved as a quick add' : 'Save as a quick add'}</Text>
            </Pressable>
          ) : null}
        </View>

        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cats}
            keyboardShouldPersistTaps="handled"
          >
            {[...cats.filter((c) => c.id === first), ...cats.filter((c) => c.id !== first)].map((c) => {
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
                    pickedCategory.current = true;
                    setCategory(c.id);
                  }}
                  style={[styles.cat, on && { backgroundColor: c.color, borderColor: c.color }]}
                >
                  <Ionicons name={c.icon} size={16} color={on ? colors.onStrong : c.color} />
                  <Text style={[styles.catText, on && { color: colors.onStrong }]}>{c.label}</Text>
                </Pressable>
              );
            })}
            <Pressable
              testID="cat-new"
              accessibilityRole="button"
              accessibilityLabel="New category"
              onPress={() => {
                tap();
                router.push({ pathname: '/categories', params: { new: '1' } });
              }}
              style={styles.cat}
            >
              <Ionicons name="add" size={16} color={colors.ink} />
              <Text style={styles.catText}>New</Text>
            </Pressable>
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
          <Text style={[styles.preview, (fund ? fundLeft : trip && forTrip ? tripLeft : preview) < 0 && { color: colors.coral }]}>
            {fund
              ? fundLeft >= 0
                ? `Leaves ${fmt(fundLeft, currency)} in ${fund.name}`
                : `${fmt(-fundLeft, currency)} more than ${fund.name} holds, from your paycheck`
              : isShared
              ? `Your half, ${fmt(Math.round(cents / 2), currency)}, counts toward today`
              : trip && forTrip
              ? tripLeft >= 0
                ? `Leaves ${fmt(tripLeft, currency)} of your ${trip.name} budget`
                : `${fmt(-tripLeft, currency)} over the trip budget, from your paycheck`
              : preview >= 0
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
  quickToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  tripChip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, marginTop: space.sm },
  tripChipOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  tripText: { fontSize: 13, fontWeight: '700', color: colors.sub },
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
