import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bill, BillKind, centsToInput, fmt, nextDue, ordinal, parseCents, shortDate, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { CalendarPicker } from './CalendarPicker';
import { Button, Card, Field, IconCircle, Label, tap } from './ui';

const SUGGESTIONS: { name: string; kind: BillKind }[] = [
  { name: 'Rent', kind: 'bill' },
  { name: 'Phone', kind: 'bill' },
  { name: 'Internet', kind: 'bill' },
  { name: 'Electricity', kind: 'bill' },
  { name: 'Insurance', kind: 'bill' },
  { name: 'Car payment', kind: 'bill' },
  { name: 'Streaming', kind: 'subscription' },
  { name: 'Music', kind: 'subscription' },
  { name: 'Gym', kind: 'subscription' },
  { name: 'Cloud storage', kind: 'subscription' },
];

export function BillsEditor() {
  const { state, saveBill, deleteBill } = useStore();
  const currency = state.settings.currency;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState<Date | null>(null);
  const [kind, setKind] = useState<BillKind>('bill');
  const [open, setOpen] = useState(false);

  const total = state.bills.reduce((s, b) => s + b.amountCents, 0);
  const unused = SUGGESTIONS.filter((s) => !state.bills.some((b) => b.name.toLowerCase() === s.name.toLowerCase()));
  const valid = name.trim().length > 0 && parseCents(amount) > 0 && !!due;
  const sorted = [...state.bills].sort((a, z) => nextDue(a).getTime() - nextDue(z).getTime());

  const startNew = (preset?: { name: string; kind: BillKind }) => {
    tap();
    setEditingId(null);
    setName(preset?.name ?? '');
    setKind(preset?.kind ?? 'bill');
    setAmount('');
    setDue(null);
    setOpen(true);
  };
  const startEdit = (b: Bill) => {
    tap();
    setEditingId(b.id);
    setName(b.name);
    setKind(b.kind);
    setAmount(centsToInput(b.amountCents));
    setDue(nextDue(b));
    setOpen(true);
  };
  const commit = () => {
    if (!due) return;
    saveBill({ id: editingId ?? undefined, name: name.trim(), amountCents: parseCents(amount), day: due.getDate(), kind });
    haptic.success();
    setOpen(false);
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
                  {b.kind === 'subscription' ? 'Subscription · ' : ''}Due the {ordinal(b.day)}, next {shortDate(nextDue(b))}
                </Text>
              </View>
              <Text style={styles.billAmount}>{fmt(b.amountCents, currency, { trim: true })}</Text>
            </Pressable>
          ))}
          <View style={[styles.bill, { borderTopWidth: 1, borderTopColor: colors.line }]}>
            <Text style={[type.sub, { flex: 1, fontWeight: '700' }]}>Total each month</Text>
            <Text style={styles.billAmount}>{fmt(total, currency, { trim: true })}</Text>
          </View>
        </Card>
      ) : null}

      {open ? (
        <Card style={{ gap: space.md }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Rent" autoFocus={!name} maxLength={30} />
          <Field
            label="Amount each month"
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
                ? `Repeats every month on the ${ordinal(due.getDate())}.${due.getDate() > 28 ? ' In shorter months it is due on the last day.' : ''}`
                : 'Tap the date it next comes out. It repeats every month after that.'}
            </Text>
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
            <Button title="Save" style={{ flex: 1 }} disabled={!valid} onPress={commit} testID="save-bill" />
          </View>
        </Card>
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
    height: 40,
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
  calWrap: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.lg, overflow: 'hidden' },
});
