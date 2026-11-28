import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  Bill,
  BILL_EVERY,
  BillEvery,
  BillKind,
  centsToInput,
  computeBudget,
  dayIn,
  daysInMonth,
  everyOf,
  fmt,
  monthlyCost,
  nextDue,
  ordinal,
  parseCents,
  paychecksPerMonth,
  shortDate,
  startOfDay,
} from '../lib/budget';
import { haptic } from '../lib/haptics';
import { pickedBills, suggestedBills } from '../lib/quiz';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { CalendarPicker } from './CalendarPicker';
import { Button, Card, Field, IconCircle, Label, tap } from './ui';

const SUGGESTIONS: { name: string; kind: BillKind; every?: BillEvery }[] = [
  { name: 'Rent', kind: 'bill' },
  { name: 'Mortgage', kind: 'bill' },
  { name: 'Phone', kind: 'bill' },
  { name: 'Internet', kind: 'bill' },
  { name: 'Electricity', kind: 'bill' },
  { name: 'Water', kind: 'bill' },
  { name: 'Car payment', kind: 'bill' },
  { name: 'Transit pass', kind: 'bill' },
  { name: 'Student loan', kind: 'bill' },
  { name: 'Childcare', kind: 'bill' },
  { name: 'Streaming', kind: 'subscription' },
  { name: 'Music', kind: 'subscription' },
  { name: 'Gym', kind: 'subscription' },
  { name: 'Cloud storage', kind: 'subscription' },
  { name: 'Car insurance', kind: 'bill', every: 6 },
  { name: 'Car registration', kind: 'bill', every: 12 },
  { name: 'Renters insurance', kind: 'bill', every: 12 },
  { name: 'Amazon Prime', kind: 'subscription', every: 12 },
  { name: 'Home insurance', kind: 'bill', every: 12 },
  { name: 'Pet insurance', kind: 'bill' },
];

const ONLY_IF_ASKED = new Set(['Mortgage', 'Transit pass', 'Pet insurance', 'Home insurance']);

const EVERY_TEXT: Record<BillEvery, string> = { 1: 'every month', 3: 'every 3 months', 6: 'twice a year', 12: 'once a year' };

/** The next date (today or later) that falls on this day of the month; 31 means the last day. */
function nextOn(day: number) {
  const today = startOfDay(new Date());
  const here = dayIn(today.getFullYear(), today.getMonth(), day);
  return here >= today ? here : dayIn(today.getFullYear(), today.getMonth() + 1, day);
}

/** `queue`: open each bill picked in the first-run questions in turn, so only the amount is left to type. */
export function BillsEditor({ queue = false, onQueueOpen }: { queue?: boolean; onQueueOpen?: (open: boolean) => void } = {}) {
  const { state, saveBill, deleteBill } = useStore();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  // Small phones (iPhone SE): leave out the running total while a queued bill is open, so Save stays on screen.
  const short = useWindowDimensions().height < 720;
  // Twice-a-year and yearly bills in the queue: which of the next months it is due in (0 = this month).
  const [monthOffset, setMonthOffset] = useState(0);
  const has = (n: string) => state.bills.some((b) => b.name.toLowerCase() === n.toLowerCase());
  const queued = (except: string[] = []) =>
    queue
      ? pickedBills(state.settings.quiz)
          .filter((n) => !has(n) && !skipped.includes(n) && !except.includes(n))
          .map((n) => SUGGESTIONS.find((x) => x.name === n)!)
          .filter(Boolean)
      : [];
  const [firstQueued] = useState(() => queued()[0]);
  const currency = state.settings.currency;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState(firstQueued?.name ?? '');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState<Date | null>(() => (firstQueued && /^(rent|mortgage)$/i.test(firstQueued.name) ? nextOn(1) : null));
  const [kind, setKind] = useState<BillKind>(firstQueued?.kind ?? 'bill');
  const [every, setEvery] = useState<BillEvery>(firstQueued?.every ?? 1);
  const [weeks, setWeeks] = useState<0 | 1 | 2>(0); // weekly bills: every 1 or 2 weeks
  const [open, setOpen] = useState(!!firstQueued);
  // Monthly bills: quick choices for the due day; the calendar only when asked for.
  const [pickDate, setPickDate] = useState(false);
  const ppm = paychecksPerMonth(state.settings.pay);
  const perCheck = (cents: number, e: BillEvery) => Math.ceil(cents / (e * ppm) / 100) * 100;

  const total = state.bills.reduce((s, b) => s + monthlyCost(b), 0);
  // What this paycheck really sets aside for each bill; more than usual if it is due soon after you started.
  const thisCheck = new Map(computeBudget(state).planned.map((p) => [p.id, p.amountCents]));
  const hasOther = state.bills.some((b) => everyOf(b) > 1);
  // What the first-run answers point to goes first; Mortgage, Transit pass and Pet insurance only show when they apply.
  const first = suggestedBills(state.settings.quiz);
  const rank = (n: string) => (first.includes(n) ? first.indexOf(n) : first.length + SUGGESTIONS.findIndex((x) => x.name === n));
  const unused = SUGGESTIONS.filter((s) => !state.bills.some((b) => b.name.toLowerCase() === s.name.toLowerCase()))
    .filter((s) => !ONLY_IF_ASKED.has(s.name) || first.includes(s.name))
    .sort((a, z) => rank(a.name) - rank(z.name));
  const valid = name.trim().length > 0 && parseCents(amount) > 0 && !!due;
  const monthlyQuick = !weeks && every === 1 && !pickDate;
  /** The day grid, also for bills every few months while in the queue (with a month row), so it fits on one screen. */
  const gridMonths = !weeks && every > 1 && !pickDate && queue && !editingId;
  const gridMode = monthlyQuick || gridMonths;
  const onDay = (d: number, offset = monthOffset) => {
    if (!gridMonths) return nextOn(d);
    const today = startOfDay(new Date());
    const at = dayIn(today.getFullYear(), today.getMonth() + offset, d);
    return at >= today ? at : dayIn(today.getFullYear(), today.getMonth() + offset + every, d);
  };
  // Bank payments from about the last month and a half show as paid.
  const paidSince = new Date().getTime() - 45 * 864e5;
  const sorted = [...state.bills].sort((a, z) => nextDue(a).getTime() - nextDue(z).getTime());

  const startNew = (preset?: { name: string; kind: BillKind; every?: BillEvery }) => {
    tap();
    setEditingId(null);
    setName(preset?.name ?? '');
    setKind(preset?.kind ?? 'bill');
    setEvery(preset?.every ?? 1);
    setWeeks(0);
    setAmount('');
    // Rent and mortgages are almost always due on the 1st.
    setDue(preset && /^(rent|mortgage)$/i.test(preset.name) ? nextOn(1) : null);
    setPickDate(false);
    setMore(false);
    setMonthOffset(0);
    setOpen(true);
  };
  const startEdit = (b: Bill) => {
    tap();
    setEditingId(b.id);
    setName(b.name);
    setKind(b.kind);
    setEvery(everyOf(b));
    setWeeks(b.everyWeeks ?? 0);
    setAmount(centsToInput(b.amountCents));
    setDue(nextDue(b));
    setPickDate(!!b.everyWeeks || everyOf(b) > 1);
    setOpen(true);
  };
  const commit = (another = false) => {
    if (!due) return;
    saveBill({
      id: editingId ?? undefined,
      name: name.trim(),
      amountCents: parseCents(amount),
      day: due.getDate(),
      kind,
      every: weeks ? 1 : every,
      month: !weeks && every > 1 ? due.getMonth() : undefined,
      everyWeeks: weeks || undefined,
      anchor: weeks ? startOfDay(due).getTime() : undefined,
    });
    haptic.success();
    const next = editingId ? undefined : queued([name.trim()])[0];
    if (another) startNew();
    else if (next) startNew(next);
    else setOpen(false);
  };
  /** In the queue: not this one, on to the next. */
  const skipQueued = () => {
    setSkipped((x) => [...x, name.trim()]);
    const next = queued([name.trim()])[0];
    if (next) startNew(next);
    else setOpen(false);
  };
  const inQueue = queue && !editingId && pickedBills(state.settings.quiz).includes(name.trim());
  // In the queue it is just the amount and the day; the rest is one tap away.
  const simple = inQueue && !more;
  // Tell the screen while a bill from the queue is open, so it can make room (it hides its own footer).
  const queueOpen = open && inQueue;
  useEffect(() => {
    onQueueOpen?.(queueOpen);
  }, [queueOpen, onQueueOpen]);

  return (
    <View style={{ gap: space.md }}>
      {queue && open && !editingId && sorted.length > 0 && !short ? (
        <Text testID="bills-added" style={[type.sub, { fontWeight: '700' }]}>
          {sorted.length} added · {fmt(total, currency, { trim: true })} a month
        </Text>
      ) : sorted.length > 0 && !(queue && open && !editingId) ? (
        <Card style={{ paddingVertical: 4 }}>
          {sorted.map((b, i) => (
            <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`Edit ${b.name}`} onPress={() => startEdit(b)} style={[styles.bill, i < sorted.length - 1 && styles.border]}>
              <IconCircle icon={b.kind === 'subscription' ? 'repeat' : 'receipt-outline'} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{b.name}</Text>
                <Text style={type.sub}>
                  {b.kind === 'subscription' ? 'Subscription · ' : ''}
                  {b.everyWeeks
                    ? `Every ${b.everyWeeks === 1 ? 'week' : '2 weeks'}, next ${shortDate(nextDue(b))}`
                    : everyOf(b) === 1
                      ? `Due the ${ordinal(b.day)}, next ${shortDate(nextDue(b))}`
                      : `${BILL_EVERY.find((x) => x.id === everyOf(b))!.label}, next ${shortDate(nextDue(b))} · saving ${fmt(thisCheck.get(b.id) ?? perCheck(b.amountCents, everyOf(b)), currency, { trim: true })} this paycheck`}
                </Text>
                {state.settings.billsPaid?.[b.id] && state.settings.billsPaid[b.id].at > paidSince ? (
                  <Text testID={`bill-paid-${b.name}`} style={[type.sub, { color: colors.accent, fontWeight: '700', fontSize: 13 }]}>
                    ✓ Paid {shortDate(new Date(state.settings.billsPaid[b.id].at))} · from your bank
                  </Text>
                ) : null}
              </View>
              <Text style={styles.billAmount}>{fmt(b.amountCents, currency, { trim: true })}</Text>
            </Pressable>
          ))}
          <View style={[styles.bill, { borderTopWidth: 1, borderTopColor: colors.line }]}>
            <Text style={[type.sub, { flex: 1, fontWeight: '700' }]}>{hasOther ? 'About this much a month' : 'Total each month'}</Text>
            <Text style={styles.billAmount}>{fmt(total, currency, { trim: true })}</Text>
          </View>
        </Card>
      ) : null}

      {open ? (
        <View>
          <Card style={{ gap: simple ? space.sm + 4 : space.md }}>
            {simple ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Text testID="bill-title" style={type.h2}>
                    {name}
                  </Text>
                  {every > 1 ? <Text style={[type.sub, { fontSize: 13 }]}>{EVERY_TEXT[every]}</Text> : null}
                </View>
                <Pressable testID="bill-more" accessibilityRole="button" onPress={() => setMore(true)} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>Not monthly?</Text>
                </Pressable>
              </View>
            ) : (
              <Field testID="bill-name" label="Name" value={name} onChangeText={setName} placeholder="Rent" autoFocus={!name} maxLength={30} />
            )}
            {simple ? null : (
              <View style={{ gap: space.xs }}>
                <Label>How often</Label>
                <View style={styles.chips}>
                  {([1, 2] as const).map((w) => (
                    <Pressable
                      key={`w${w}`}
                      testID={`bill-weeks-${w}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: weeks === w }}
                      onPress={() => {
                        tap();
                        setWeeks(w);
                        setEvery(1);
                      }}
                      style={[styles.chip, weeks === w && styles.kindOn]}
                    >
                      <Text style={[styles.chipText, weeks === w && { color: colors.onStrong }]}>{w === 1 ? 'Every week' : 'Every 2 weeks'}</Text>
                    </Pressable>
                  ))}
                  {BILL_EVERY.map((o) => {
                    const on = !weeks && every === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        testID={`bill-every-${o.id}`}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => {
                          tap();
                          setEvery(o.id);
                          setWeeks(0);
                        }}
                        style={[styles.chip, on && styles.kindOn]}
                      >
                        <Text style={[styles.chipText, on && { color: colors.onStrong }]}>{o.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            <Field
              label={weeks ? 'Amount each time' : every === 1 ? 'Amount each month' : 'Amount each time'}
              prefix={currency}
              value={amount}
              onChangeText={setAmount}
              placeholder="0"
              keyboardType="decimal-pad"
              testID="bill-amount"
              autoFocus={simple}
            />
            {simple ? null : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['bill', 'subscription'] as const).map((k) => (
                  <Pressable
                    key={k}
                    testID={`bill-kind-${k}`}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: kind === k }}
                    onPress={() => {
                      tap();
                      setKind(k);
                    }}
                    style={[styles.kind, kind === k && styles.kindOn]}
                  >
                    <Ionicons name={k === 'bill' ? 'receipt-outline' : 'repeat'} size={16} color={kind === k ? colors.onStrong : colors.ink} />
                    <Text style={[styles.kindText, kind === k && { color: colors.onStrong }]}>{k === 'bill' ? 'Bill' : 'Subscription'}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={{ gap: space.xs }}>
              <Label>{monthlyQuick ? 'Which day is it due?' : gridMonths ? 'Which month and day is it next due?' : 'When is it next due?'}</Label>
              {gridMode ? (
                <View style={{ gap: space.xs }}>
                  {gridMonths ? (
                    <View style={[styles.months, every > 6 && { flexWrap: 'wrap' }]}>
                      {Array.from({ length: every }, (_, i) => i).map((i) => {
                        const d = new Date();
                        const label = new Date(d.getFullYear(), d.getMonth() + i, 1).toLocaleDateString(undefined, { month: 'short' });
                        const on = monthOffset === i;
                        return (
                          <Pressable
                            key={i}
                            testID={`bill-month-${i}`}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            onPress={() => {
                              tap();
                              setMonthOffset(i);
                              if (due) setDue(onDay(due.getDate(), i));
                            }}
                            style={[styles.month, every > 6 && { flexBasis: '15%' }, on && styles.kindOn]}
                          >
                            <Text style={[styles.monthText, on && { color: colors.onStrong }]}>{label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  <View style={styles.dayGrid}>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
                      const on = !!due && due.getDate() === Math.min(d, daysInMonth(due.getFullYear(), due.getMonth())) && (d <= 28 || due.getDate() >= 28);
                      return (
                        <Pressable
                          key={d}
                          testID={`bill-day-${d}`}
                          accessibilityRole="radio"
                          accessibilityLabel={`The ${ordinal(d)}`}
                          accessibilityState={{ checked: on }}
                          onPress={() => {
                            tap();
                            setDue(onDay(d));
                          }}
                          style={[styles.day, on && styles.dayOn]}
                        >
                          <Text style={[styles.dayText, on && { color: colors.onAccent }]}>{d}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {simple ? null : (
                  <Pressable
                    testID="bill-day-pick"
                    accessibilityRole="button"
                    onPress={() => {
                      tap();
                      setPickDate(true);
                    }}
                    hitSlop={8}
                    style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
                  >
                    <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 14 }}>Use a calendar</Text>
                  </Pressable>
                  )}
                </View>
              ) : (
                <View style={styles.calWrap}>
                  <CalendarPicker testPrefix="bill-cal" selected={due} minDate={startOfDay(new Date())} onSelect={setDue} />
                </View>
              )}
              {simple ? null : (
                <Text style={[type.sub, { fontSize: 13 }]}>
                  {due
                    ? weeks
                      ? `Repeats every ${weeks === 1 ? '' : '2 '}week${weeks === 1 ? '' : 's'} on ${due.toLocaleDateString(undefined, { weekday: 'long' })}s, about ${fmt(Math.round((parseCents(amount) * 52) / 12 / weeks), currency, { trim: true })} a month.`
                      : every === 1
                        ? `Repeats every month on the ${ordinal(due.getDate())}.${due.getDate() > 28 ? ' In shorter months it is due on the last day.' : ''}`
                        : `Repeats ${EVERY_TEXT[every]} from ${shortDate(due)}.`
                    : monthlyQuick
                      ? 'Tap the day of the month it comes out. Days past the end of a short month fall on its last day.'
                      : `Tap the date it next comes out. It repeats ${weeks ? (weeks === 1 ? 'every week' : 'every 2 weeks') : EVERY_TEXT[every]} after that.`}
                </Text>
              )}
              {!weeks && every > 1 && parseCents(amount) > 0 && !simple ? (
                <Text testID="bill-saving" style={[type.sub, { fontSize: 13, color: colors.accent, fontWeight: '700' }]}>
                  Leftover puts away about {fmt(perCheck(parseCents(amount), every), currency, { trim: true })} each paycheck, so it is ready when it is due.
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {editingId ? (
                <Button
                  title="Remove"
                  variant="ghost"
                  style={{ flex: 1 }}
                  onPress={() => {
                    deleteBill(editingId);
                    setOpen(false);
                  }}
                />
              ) : (
                <Button testID="bill-cancel" title={inQueue ? 'Skip' : 'Cancel'} variant="ghost" style={{ flex: 1 }} onPress={inQueue ? skipQueued : () => setOpen(false)} />
              )}
              <Button title="Save" style={{ flex: 1 }} disabled={!valid} onPress={() => commit()} testID="save-bill" />
            </View>
            {!editingId && !inQueue ? (
              <Pressable testID="save-bill-another" accessibilityRole="button" disabled={!valid} onPress={() => commit(true)} style={[styles.another, !valid && { opacity: 0.4 }]}>
                <Text style={styles.anotherText}>Save and add another</Text>
              </Pressable>
            ) : null}
          </Card>
        </View>
      ) : (
        <>
          <View style={styles.chips}>
            {unused.map((s) => (
              <Pressable key={s.name} accessibilityRole="button" accessibilityLabel={`Add ${s.name}`} onPress={() => startNew(s)} style={styles.chip}>
                <Ionicons name="add" size={16} color={colors.ink} />
                <Text style={styles.chipText}>{s.name}</Text>
              </Pressable>
            ))}
          </View>
          <Button title="Add a different bill" variant="ghost" onPress={() => startNew()} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  months: { flexDirection: 'row', gap: 4 },
  month: { flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card },
  monthText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  // A seventh of the row each, at any width, so a month is always five even rows; the border is the gap.
  day: { width: '14.2857%', maxWidth: 48, aspectRatio: 1, borderRadius: 24, borderWidth: 2, borderColor: colors.card, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  dayOn: { backgroundColor: colors.accent },
  dayText: { fontSize: 15, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  bill: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  billAmount: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  kind: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  kindOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  kindText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  another: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  anotherText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  calWrap: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.lg, overflow: 'hidden' },
});
