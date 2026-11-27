import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bill, centsToInput, fmt, ordinal, parseCents } from '../lib/budget';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { Button, Card, Field, IconCircle, tap } from './ui';

const SUGGESTIONS = ['Rent', 'Phone', 'Internet', 'Electricity', 'Insurance', 'Streaming', 'Gym', 'Loan'];

export function BillsEditor() {
  const { state, saveBill, deleteBill } = useStore();
  const currency = state.settings.currency;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [open, setOpen] = useState(false);

  const total = state.bills.reduce((s, b) => s + b.amountCents, 0);
  const unused = SUGGESTIONS.filter((s) => !state.bills.some((b) => b.name.toLowerCase() === s.toLowerCase()));
  const valid = name.trim().length > 0 && parseCents(amount) > 0;

  const startNew = (preset = '') => {
    tap();
    setEditingId(null);
    setName(preset);
    setAmount('');
    setDay('1');
    setOpen(true);
  };
  const startEdit = (b: Bill) => {
    tap();
    setEditingId(b.id);
    setName(b.name);
    setAmount(centsToInput(b.amountCents));
    setDay(String(b.day));
    setOpen(true);
  };
  const commit = () => {
    const d = Math.min(31, Math.max(1, parseInt(day, 10) || 1));
    saveBill({ id: editingId ?? undefined, name: name.trim(), amountCents: parseCents(amount), day: d });
    setOpen(false);
  };

  return (
    <View style={{ gap: space.md }}>
      {state.bills.length > 0 ? (
        <Card style={{ paddingVertical: 4 }}>
          {state.bills.map((b, i) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${b.name}`}
              onPress={() => startEdit(b)}
              style={[styles.bill, i < state.bills.length - 1 && styles.border]}
            >
              <IconCircle icon="receipt-outline" />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{b.name}</Text>
                <Text style={type.sub}>Every month on the {ordinal(b.day)}</Text>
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
          <Field label="Bill name" value={name} onChangeText={setName} placeholder="Rent" autoFocus={!name} maxLength={30} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 2 }}>
              <Field
                label="Amount"
                prefix={currency}
                value={amount}
                onChangeText={setAmount}
                placeholder="0"
                keyboardType="decimal-pad"
                testID="bill-amount"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Day due" value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} />
            </View>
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
            <Button title="Save bill" style={{ flex: 1 }} disabled={!valid} onPress={commit} testID="save-bill" />
          </View>
        </Card>
      ) : (
        <>
          <View style={styles.chips}>
            {unused.map((s) => (
              <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Add ${s}`} onPress={() => startNew(s)} style={styles.chip}>
                <Ionicons name="add" size={16} color={colors.ink} />
                <Text style={styles.chipText}>{s}</Text>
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
});
