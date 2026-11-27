import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bar, Stat, Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label } from '../components/ui';
import { fmt, parseCents, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { Debt, HIGH_INTEREST, payoff, payoffOrder } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function DebtsScreen() {
  const { state, updateTools } = useStore();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const debts = state.tools.debts;
  const order = payoffOrder(debts);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(debts.length === 0);
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [apr, setApr] = useState('');
  const [min, setMin] = useState('');
  const [pay, setPay] = useState('');

  const total = debts.reduce((t, d) => t + d.balanceCents, 0);
  const mins = debts.reduce((t, d) => t + d.minCents, 0);
  const interest = debts.reduce((t, d) => t + Math.round((d.balanceCents * d.apr) / 100 / 12), 0);
  const high = order.filter((d) => d.apr > HIGH_INTEREST);
  const set = (fn: (d: Debt[]) => Debt[]) => updateTools((t) => ({ ...t, debts: fn(t.debts) }));

  const add = () => {
    const b = parseCents(balance);
    set((d) => [...d, { id: uid(), name: name.trim(), balanceCents: b, originalCents: b, apr: parseFloat(apr) || 0, minCents: parseCents(min) }]);
    haptic.success();
    setName('');
    setBalance('');
    setApr('');
    setMin('');
    setAdding(false);
  };

  return (
    <RouteSheet title="Debts">
      <MascotSays
        compact
        mood={high.length ? 'worried' : debts.length ? 'happy' : 'wave'}
        message={
          debts.length === 0
            ? 'List what you owe. Then pay the highest interest first, it costs you the least.'
            : high.length
              ? `${high[0].name} at ${high[0].apr}% is your most expensive debt. Every extra dollar goes there first.`
              : 'Nothing above 10% interest. Keep paying on time and it will shrink.'
        }
      />
      {debts.length ? (
        <Card style={{ gap: space.sm }}>
          <Label>You owe</Label>
          <Text style={styles.big}>{money(total)}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Stat value={money(mins)} label="minimums a month" />
            <Stat value={money(interest)} label="interest a month" tone={interest ? colors.coral : colors.ink} />
          </View>
        </Card>
      ) : null}

      {order.length ? <Label>Pay off in this order</Label> : null}
      {order.map((d, i) => {
        const p = payoff(d.balanceCents, d.apr, d.minCents);
        const isOpen = open === d.id;
        return (
          <FadeInUp key={d.id}>
            <Pressable testID={`debt-${d.name}`} accessibilityRole="button" onPress={() => setOpen(isOpen ? null : d.id)}>
              <Card style={{ gap: space.sm }}>
                <View style={styles.row}>
                  <View style={[styles.rank, i === 0 && { backgroundColor: colors.strong }]}>
                    <Text style={[styles.rankText, i === 0 && { color: colors.onStrong }]}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '700' }]}>{d.name}</Text>
                    <Text style={type.sub}>
                      {d.apr}% APR · {money(d.minCents)} a month
                    </Text>
                  </View>
                  <Text style={styles.amount}>{money(d.balanceCents)}</Text>
                </View>
                {d.apr > HIGH_INTEREST ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>High interest · pay this first</Text>
                  </View>
                ) : null}
                <Bar value={d.originalCents ? 1 - d.balanceCents / d.originalCents : 0} />
                <Text style={[type.sub, { fontSize: 13 }]}>
                  Paid {money(d.originalCents - d.balanceCents)} of {money(d.originalCents)} ·{' '}
                  {p.months === Infinity
                    ? 'the minimum does not cover the interest'
                    : `${p.months} months at the minimum, ${money(p.interest)} interest`}
                </Text>
                {isOpen ? (
                  <View style={{ gap: space.sm }}>
                    <Field label="Record a payment" prefix={state.settings.currency} value={pay} onChangeText={setPay} keyboardType="decimal-pad" placeholder="0" testID="debt-pay" />
                    <View style={{ flexDirection: 'row', gap: space.sm }}>
                      <Button
                        title="Remove"
                        variant="ghost"
                        style={{ flex: 1 }}
                        onPress={() => set((all) => all.filter((x) => x.id !== d.id))}
                      />
                      <Button
                        testID="debt-pay-save"
                        title="Pay"
                        style={{ flex: 1 }}
                        disabled={parseCents(pay) <= 0}
                        onPress={() => {
                          const amt = parseCents(pay);
                          set((all) => all.map((x) => (x.id === d.id ? { ...x, balanceCents: Math.max(0, x.balanceCents - amt) } : x)));
                          setPay('');
                          haptic.success();
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            </Pressable>
          </FadeInUp>
        );
      })}
      {debts.some((d) => d.balanceCents === 0) ? (
        <Text style={[type.sub, { textAlign: 'center', color: colors.accent, fontWeight: '700' }]}>
          Paid off: {debts.filter((d) => d.balanceCents === 0).map((d) => d.name).join(', ')}
        </Text>
      ) : null}

      {adding ? (
        <Card style={{ gap: space.md }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Credit card" testID="debt-name" maxLength={30} />
          <Field label="Balance" prefix={state.settings.currency} value={balance} onChangeText={setBalance} keyboardType="decimal-pad" placeholder="0" testID="debt-balance" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Field label="Interest (APR %)" value={apr} onChangeText={setApr} keyboardType="decimal-pad" placeholder="24.9" testID="debt-apr" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Minimum a month" prefix={state.settings.currency} value={min} onChangeText={setMin} keyboardType="decimal-pad" placeholder="0" testID="debt-min" />
            </View>
          </View>
          <Button testID="debt-save" title="Add debt" disabled={!name.trim() || parseCents(balance) <= 0} onPress={add} />
        </Card>
      ) : (
        <Button testID="debt-add" title="Add a debt" variant="ghost" onPress={() => setAdding(true)} />
      )}
      <Tip>
        Debt above 10% interest usually costs more than savings earn, so pay it down first. Add each minimum payment as a
        bill too, so it comes out of the right paycheck.
      </Tip>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 36, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rank: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 15, fontWeight: '800', color: colors.ink },
  amount: { fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.coralSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.coral },
});
