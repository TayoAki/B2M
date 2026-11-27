import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bar, Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label, Money } from '../components/ui';
import { centsToInput, fmt, parseCents, shortDate, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { GiveRequest, givingYear } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const SLEEP = 24 * 3600000; // sleep on any request that is not urgent

export function GivingScreen() {
  const { state, updateTools, addExpense } = useStore();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const y = givingYear(state);
  const [now] = useState(() => Date.now());
  const [limit, setLimit] = useState(centsToInput(y.limit));
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [loan, setLoan] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const requests = [...state.tools.giving.requests].sort((a, z) => z.askedAt - a.askedAt);
  const setReq = (id: string, patch: Partial<GiveRequest>) =>
    updateTools((t) => ({ ...t, giving: { ...t.giving, requests: t.giving.requests.map((r) => (r.id === id ? { ...r, ...patch } : r)) } }));

  const add = () => {
    updateTools((t) => ({
      ...t,
      giving: {
        ...t.giving,
        requests: [...t.giving.requests, { id: uid(), person: person.trim(), amountCents: parseCents(amount), reason: reason.trim(), loan, askedAt: Date.now(), status: 'thinking' }],
      },
    }));
    setFlash(`Noted. Sleep on it and decide tomorrow. ${loan ? 'Only lend what you would be fine never seeing again.' : ''}`);
    setPerson('');
    setAmount('');
    setReason('');
    setLoan(false);
    haptic.success();
  };

  return (
    <RouteSheet title="Sharing">
      <MascotSays
        compact
        mood={y.left < 0 ? 'worried' : 'happy'}
        message={
          flash ??
          (y.limit <= 0
            ? 'Set a giving limit for the year. Once it is used, saying no gets easier.'
            : y.left < 0
              ? `You are ${money(-y.left)} past your giving limit. It is OK to say no for the rest of the year.`
              : `${money(y.left)} left to give this year. Generous, on purpose.`)
        }
      />
      <Card style={{ gap: space.sm }}>
        <Label>Given in {new Date().getFullYear()}</Label>
        <Money cents={y.given} currency={state.settings.currency} size={36} />
        <Bar value={y.limit > 0 ? y.given / y.limit : 0} color={y.left < 0 ? colors.coral : '#B7791F'} />
        <Text style={type.sub}>of a {money(y.limit)} limit for the year</Text>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Yearly giving limit" prefix={state.settings.currency} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" testID="give-limit" />
          </View>
          <Button
            testID="give-limit-save"
            title="Set"
            variant="ghost"
            style={{ paddingHorizontal: 22 }}
            onPress={() => {
              updateTools((t) => ({ ...t, giving: { ...t.giving, yearLimitCents: parseCents(limit) } }));
              haptic.select();
            }}
          />
        </View>
      </Card>

      <Card style={{ gap: space.md }}>
        <Label>Someone asked for money</Label>
        <Field value={person} onChangeText={setPerson} placeholder="Who" testID="give-person" maxLength={30} />
        <Field prefix={state.settings.currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="How much" testID="give-amount" />
        <Field value={reason} onChangeText={setReason} placeholder="What for (optional)" maxLength={60} />
        <Pressable
          testID="give-loan"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: loan }}
          onPress={() => {
            haptic.select();
            setLoan(!loan);
          }}
          style={styles.toggle}
        >
          <Ionicons name={loan ? 'checkbox' : 'square-outline'} size={22} color={colors.ink} />
          <Text style={[type.body, { flex: 1 }]}>They call it a loan</Text>
        </Pressable>
        {loan ? <Text style={[type.sub, { fontSize: 13, marginTop: -8 }]}>Treat a loan as a gift. If it comes back, that is a bonus.</Text> : null}
        <Button testID="give-add" title="Log the request" disabled={!person.trim() || parseCents(amount) <= 0} onPress={add} />
      </Card>

      {requests.length ? <Label>Requests</Label> : null}
      {requests.map((r) => {
        const ready = now - r.askedAt >= SLEEP;
        const over = y.left - r.amountCents < 0;
        return (
          <FadeInUp key={r.id}>
            <Card style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{r.person.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>
                    {r.person}
                    {r.loan ? ' · loan' : ''}
                  </Text>
                  <Text style={type.sub}>
                    {r.status === 'thinking'
                      ? ready
                        ? 'Slept on it. Ready to decide'
                        : `Asked ${shortDate(new Date(r.askedAt))} · decide tomorrow`
                      : r.status === 'gave'
                        ? `Gave ${shortDate(new Date(r.decidedAt ?? r.askedAt))}`
                        : r.status === 'repaid'
                          ? 'Paid back'
                          : 'Said no'}
                    {r.reason ? ` · ${r.reason}` : ''}
                  </Text>
                </View>
                <Text style={styles.amount}>{money(r.amountCents)}</Text>
              </View>
              {r.status === 'thinking' && over ? (
                <Text style={[type.sub, { fontSize: 13, color: colors.coral }]}>This would take you past your limit.</Text>
              ) : null}
              {r.status === 'thinking' ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    testID={`give-no-${r.person}`}
                    title="Say no"
                    variant="ghost"
                    style={{ flex: 1, height: 44 }}
                    onPress={() => {
                      setReq(r.id, { status: 'declined', decidedAt: Date.now() });
                      setFlash('No is a full sentence. You protected your plan.');
                    }}
                  />
                  <Button
                    testID={`give-yes-${r.person}`}
                    title="Give"
                    style={{ flex: 1, height: 44 }}
                    onPress={() => {
                      setReq(r.id, { status: 'gave', decidedAt: Date.now() });
                      addExpense({ amountCents: r.amountCents, category: 'giving', note: `Gave to ${r.person}`, ts: Date.now() });
                      setFlash(`Given to ${r.person}. It comes out of sharing, not your daily number.`);
                    }}
                  />
                </View>
              ) : null}
              {r.status === 'gave' && r.loan ? (
                <Button title="They paid it back" variant="ghost" style={{ height: 44 }} onPress={() => setReq(r.id, { status: 'repaid' })} />
              ) : null}
            </Card>
          </FadeInUp>
        );
      })}
      <Tip>Before you cosign anything, assume you will be the one paying it.</Tip>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.warmSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 17, fontWeight: '800', color: colors.warm },
  amount: { fontSize: 17, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  pill: { borderRadius: radius.pill },
});
