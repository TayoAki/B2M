import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bill, BILL_EVERY, BillEvery, BillKind, centsToInput, computeBudget, everyOf, fmt, monthlyCost, nextDue, ordinal, parseCents, paychecksPerMonth, shortDate, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { CalendarPicker } from './CalendarPicker';
import { Button, Card, Field, IconCircle, Label, tap } from './ui';

const SUGGESTIONS: { name: string; kind: BillKind; every?: BillEvery }[] = [
  { name: 'Rent', kind: 'bill' },
  { name: 'Phone', kind: 'bill' },
  { name: 'Internet', kind: 'bill' },
  { name: 'Electricity', kind: 'bill' },
  { name: 'Water', kind: 'bill' },
  { name: 'Car payment', kind: 'bill' },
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
];

const EVERY_TEXT: Record<BillEvery, string> = { 1: 'every month', 3: 'every 3 months', 6: 'twice a year', 12: 'once a year' };

export function BillsEditor() {
  const { state, saveBill, deleteBill } = useStore();
  const currency = state.settings.currency;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState<Date | null>(null);
  const [kind, setKind] = useState<BillKind>('bill');
  const [every, setEvery] = useState<BillEvery>(1);
  const [open, setOpen] = useState(false);
  const ppm = paychecksPerMonth(state.settings.pay);
  const perCheck = (cents: number, e: BillEvery) => Math.ceil(cents / (e * ppm) / 100) * 100;

  const total = state.bills.reduce((s, b) => s + monthlyCost(b), 0);
  // What this paycheck really sets aside for each bill; more than usual if it is due soon after you started.
  const thisCheck = new Map(computeBudget(state).planned.map((p) => [p.id, p.amountCents]));
  const hasOther = state.bills.some((b) => everyOf(b) > 1);
  const unused = SUGGESTIONS.filter((s) => !state.bills.some((b) => b.name.toLowerCase() === s.name.toLowerCase()));
  const valid = name.trim().length > 0 && parseCents(amount) > 0 && !!due;
  const sorted = [...state.bills].sort((a, z) => nextDue(a).getTime() - nextDue(z).getTime());

  const startNew = (preset?: { name: string; kind: BillKind; every?: BillEvery }) => {
    tap();
    setEditingId(null);
    setName(preset?.name ?? '');
    setKind(preset?.kind ?? 'bill');
    setEvery(preset?.every ?? 1);
    setAmount('');
    setDue(null);
    setOpen(true);
  };
  const startEdit = (b: Bill) => {
    tap();
    setEditingId(b.id);
    setName(b.name);
    setKind(b.kind);
    setEvery(everyOf(b));
    setAmount(centsToInput(b.amountCents));
    setDue(nextDue(b));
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
      every,
      month: every > 1 ? due.getMonth() : undefined,
    });
    haptic.success();
    if (another) startNew();
    else setOpen(false);
  };

  return (
    <View style={{ gap: space.md }}>
      {sorted.length > 0 ? (
        <Card style={{ paddingVertical: 4 }}>
          {sorted.map((b, i) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${b.name}`}
              onPress={() => startEdit(b)}
              style={[styles.bill, i < sorted.length - 1 && styles.border]}
            >
              <IconCircle icon={b.kind === 'subscription' ? 'repeat' : 'receipt-outline'} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{b.name}</Text>
                <Text style={type.sub}>
                  {b.kind === 'subscription' ? 'Subscription · ' : ''}
                  {everyOf(b) === 1
                    ? `Due the ${ordinal(b.day)}, next ${shortDate(nextDue(b))}`
                    : `${BILL_EVERY.find((x) => x.id === everyOf(b))!.label}, next ${shortDate(nextDue(b))} · saving ${fmt(thisCheck.get(b.id) ?? perCheck(b.amountCents, everyOf(b)), currency, { trim: true })} this paycheck`}
                </Text>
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
        <Card style={{ gap: space.md }}>
          <Field testID="bill-name" label="Name" value={name} onChangeText={setName} placeholder="Rent" autoFocus={!name} maxLength={30} />
          <View style={{ gap: space.xs }}>
            <Label>How often</Label>
            <View style={styles.chips}>
              {BILL_EVERY.map((o) => (
                <Pressable
                  key={o.id}
                  testID={`bill-every-${o.id}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: every === o.id }}
                  onPress={() => {
                    tap();
                    setEvery(o.id);
                  }}
                  style={[styles.chip, every === o.id && styles.kindOn]}
                >
                  <Text style={[styles.chipText, every === o.id && { color: colors.onStrong }]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Field
            label={every === 1 ? 'Amount each month' : 'Amount each time'}
            prefix={currency}
            value={amount}
            onChangeText={setAmount}
            placeholder="0"
            keyboardType="decimal-pad"
            testID="bill-amount"
          />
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
          <View style={{ gap: space.xs }}>
            <Label>When is it next due?</Label>
            <View style={styles.calWrap}>
              <CalendarPicker testPrefix="bill-cal" selected={due} minDate={startOfDay(new Date())} onSelect={setDue} />
            </View>
            <Text style={[type.sub, { fontSize: 13 }]}>
              {due
                ? every === 1
                  ? `Repeats every month on the ${ordinal(due.getDate())}.${due.getDate() > 28 ? ' In shorter months it is due on the last day.' : ''}`
                  : `Repeats ${EVERY_TEXT[every]} from ${shortDate(due)}.`
                : `Tap the date it next comes out. It repeats ${EVERY_TEXT[every]} after that.`}
            </Text>
            {every > 1 && parseCents(amount) > 0 ? (
              <Text testID="bill-saving" style={[type.sub, { fontSize: 13, color: colors.accent, fontWeight: '700' }]}>
                Leftover sets aside about {fmt(perCheck(parseCents(amount), every), currency, { trim: true })} each paycheck, so it is ready when it is due.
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
              <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setOpen(false)} />
            )}
            <Button title="Save" style={{ flex: 1 }} disabled={!valid} onPress={() => commit()} testID="save-bill" />
          </View>
          {!editingId ? (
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
              <Pressable
                key={s.name}
                accessibilityRole="button"
                accessibilityLabel={`Add ${s.name}`}
                onPress={() => startNew(s)}
                style={styles.chip}
              >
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
