import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describePay, fmt, nextPaydays, parseCents, PaySchedule, shortDate, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { PaySchedulePicker } from './PlanFields';
import { Button, Card, Field, Label } from './ui';

/** Extra money in: a second job, side gig, benefits or owner's pay. Each lands on its own paydays. */
export function OtherIncomeEditor() {
  const { state, updateSettings } = useStore();
  const s = state.settings;
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [pay, setPay] = useState<PaySchedule>({ kind: 'monthly', day: 1 });

  const add = () => {
    updateSettings({ otherIncome: [...s.otherIncome, { id: uid(), name: name.trim(), amountCents: parseCents(amount), pay }] });
    haptic.success();
    setName('');
    setAmount('');
    setOpen(false);
  };

  return (
    <View style={{ gap: space.sm }}>
      <Label>Other income</Label>
      {s.otherIncome.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {s.otherIncome.map((src, i) => (
            <View key={src.id} style={[styles.row, i < s.otherIncome.length - 1 && styles.border]}>
              <Ionicons name={src.business ? 'briefcase-outline' : 'cash-outline'} size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{src.name}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>
                  {money(src.amountCents)} · {describePay(src.pay)} · next {shortDate(nextPaydays(new Date(), src.pay, 1)[0])}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${src.name}`}
                hitSlop={10}
                onPress={() => updateSettings({ otherIncome: s.otherIncome.filter((x) => x.id !== src.id) })}
              >
                <Ionicons name="close-circle" size={22} color={colors.faint} />
              </Pressable>
            </View>
          ))}
        </Card>
      ) : (
        <Text style={[type.sub, { fontSize: 13 }]}>A second job, side gig or benefits. Each one is added to the paycheck it lands in.</Text>
      )}
      {open ? (
        <Card style={{ gap: space.md }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Weekend job" testID="other-name" maxLength={30} />
          <Field label="Amount each time" prefix={s.currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" testID="other-amount" />
          <PaySchedulePicker value={pay} onChange={setPay} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setOpen(false)} />
            <Button testID="other-save" title="Add income" style={{ flex: 1 }} disabled={!name.trim() || parseCents(amount) <= 0} onPress={add} />
          </View>
        </Card>
      ) : (
        <Button testID="other-add" title="Add other income" variant="ghost" onPress={() => setOpen(true)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  pill: { borderRadius: radius.pill },
});
