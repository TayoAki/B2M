import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chips } from '../components/bits';
import { LineChart } from '../components/LineChart';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Confirm, Field, IconCircle, Label, Money } from '../components/ui';
import { centsToInput, fmt, parseCents, shortDate, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { ASSET_KINDS, monthLabel, netWorth } from '../lib/networth';
import type { Asset } from '../lib/toolsData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function NetWorthScreen() {
  const { state, updateTools } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const n = netWorth(state);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [value, setValue] = useState('');
  const [confirm, setConfirm] = useState(false);
  const history = state.tools.netWorthHistory;

  const open = (a?: Asset) => {
    haptic.select();
    const next = a ?? { id: '', name: '', kind: 'cash' as const, valueCents: 0, updatedAt: 0 };
    setEditing(next);
    setValue(a ? centsToInput(a.valueCents) : '');
  };
  const save = () => {
    if (!editing) return;
    const a: Asset = { ...editing, id: editing.id || uid(), name: editing.name.trim() || ASSET_KINDS.find((k) => k.id === editing.kind)!.label, valueCents: parseCents(value), updatedAt: new Date().getTime() };
    updateTools((t) => ({ ...t, assets: t.assets.some((x) => x.id === a.id) ? t.assets.map((x) => (x.id === a.id ? a : x)) : [...t.assets, a] }));
    haptic.success();
    setEditing(null);
  };

  const message = n.empty
    ? 'Net worth is what you own minus what you owe. Add what you have and it updates as you go.'
    : n.net < 0
      ? 'Below zero is common when you start, especially with student loans. Every debt paid down moves this up.'
      : n.change !== null && n.change > 0
        ? `Up ${money(n.change)} since ${monthLabel(n.prev!.month)}. Own more than you owe and keep widening the gap.`
        : 'Assets put money in your pocket. Debts take it out. Grow the first, shrink the second.';

  const rows: { label: string; value: number; icon: React.ComponentProps<typeof Ionicons>['name']; href: Href; sub: string; testID: string }[] = [
    { label: 'Savings', value: n.savings, icon: 'umbrella-outline', href: '/plan', sub: n.savings ? 'Your emergency fund and savings' : 'Add what you have saved', testID: 'nw-savings' },
    ...(n.buffer ? [{ label: 'Income buffer', value: n.buffer, icon: 'water-outline' as const, href: '/paycheck' as Href, sub: 'Extra from good paychecks', testID: 'nw-buffer' }] : []),
    { label: 'Saving for things', value: n.funds, icon: 'layers-outline', href: '/funds', sub: n.funds ? 'Put away for things coming up' : 'Save ahead for the big things', testID: 'nw-funds' },
    { label: 'Investments', value: n.investments, icon: 'trending-up-outline', href: '/invest', sub: state.portfolio.holdings.length ? `${state.portfolio.holdings.length} holdings, crypto live` : 'Add crypto, stocks and accounts', testID: 'nw-invest' },
  ];

  return (
    <RouteSheet title="Net worth">
      <MascotSays compact mood={n.net < 0 ? 'worried' : 'happy'} message={message} />

      <FadeInUp style={styles.hero}>
        <Text style={[type.label, { color: n.net < 0 ? colors.coralBright : colors.lime }]}>Net worth</Text>
        <View testID="nw-total">
          <Money cents={n.net} currency={currency} size={44} color={colors.onStrong} />
        </View>
        {n.change !== null ? (
          <Text style={[styles.line, { color: n.change >= 0 ? colors.lime : colors.coralBright }]}>
            {n.change >= 0 ? '+' : '-'}
            {money(Math.abs(n.change))} since {monthLabel(n.prev!.month)}
          </Text>
        ) : (
          <Text style={styles.dim}>The trend starts this month and adds a point each month.</Text>
        )}
        {history.length >= 2 ? (
          <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
            <LineChart points={history.map((h) => h.cents)} height={100} />
          </View>
        ) : null}
        <View style={styles.split}>
          <View style={{ flex: 1 }}>
            <Text style={styles.dim}>You own</Text>
            <Text style={styles.splitValue}>{money(n.assets)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.dim}>You owe</Text>
            <Text style={styles.splitValue}>{money(n.debts)}</Text>
          </View>
        </View>
      </FadeInUp>

      <View style={{ gap: space.sm }}>
        <Label>What you own</Label>
        <Card style={{ paddingVertical: 4 }}>
          {rows.map((r) => (
            <Pressable key={r.label} testID={r.testID} accessibilityRole="button" onPress={() => router.push(r.href)} style={[styles.row, styles.border]}>
              <IconCircle icon={r.icon} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{r.label}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>{r.sub}</Text>
              </View>
              <Text style={styles.value}>{money(r.value)}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.faint} />
            </Pressable>
          ))}
          {state.tools.assets.map((a) => (
            <Pressable key={a.id} testID={`nw-asset-${a.name}`} accessibilityRole="button" onPress={() => open(a)} style={[styles.row, styles.border]}>
              <IconCircle icon={ASSET_KINDS.find((k) => k.id === a.kind)!.icon} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{a.name}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>Updated {shortDate(new Date(a.updatedAt))}</Text>
              </View>
              <Text style={styles.value}>{money(a.valueCents)}</Text>
            </Pressable>
          ))}
          <Pressable testID="nw-add" accessibilityRole="button" onPress={() => open()} style={styles.row}>
            <IconCircle icon="add" color={colors.accent} />
            <Text style={[type.body, { fontWeight: '700', color: colors.accent, flex: 1 }]}>Add a home, car, cash or other</Text>
          </Pressable>
        </Card>
      </View>

      {editing ? (
        <Card style={{ gap: space.md }}>
          <Chips options={ASSET_KINDS.map((k) => ({ id: k.id, label: k.label }))} value={editing.kind} onChange={(k) => setEditing({ ...editing, kind: k })} testPrefix="nw-kind" />
          <Field testID="nw-name" label="Name (optional)" value={editing.name} onChangeText={(t) => setEditing({ ...editing, name: t })} placeholder={ASSET_KINDS.find((k) => k.id === editing.kind)!.label} maxLength={30} />
          <Field testID="nw-value" label="What it is worth today" prefix={currency} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="0" />
          {editing.kind === 'home' || editing.kind === 'car' ? (
            <Text style={[type.sub, { fontSize: 13 }]}>Add the loan on it under Debts, so what you owe comes off.</Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {editing.id ? <Button title="Remove" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirm(true)} /> : <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setEditing(null)} />}
            <Button testID="nw-save" title="Save" style={{ flex: 1 }} disabled={parseCents(value) <= 0} onPress={save} />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Label>What you owe</Label>
        <Pressable testID="nw-debts" accessibilityRole="button" onPress={() => router.push('/debts')}>
          <Card style={styles.row}>
            <IconCircle icon="card-outline" />
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '600' }]}>Debts</Text>
              <Text style={[type.sub, { fontSize: 13 }]}>
                {state.tools.debts.length ? `${state.tools.debts.length} on your list, including any mortgage or car loan` : 'Cards, loans, a mortgage: add them on Debts'}
              </Text>
            </View>
            <Text style={styles.value}>{money(n.debts)}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.faint} />
          </Card>
        </Pressable>
      </View>

      <Text style={styles.fine}>Homes, cars and other things are the values you type. A car usually loses value each year, so update it now and then.</Text>

      <Confirm
        visible={confirm}
        title={`Remove ${editing?.name ?? ''}?`}
        message="It comes off your net worth."
        confirmLabel="Remove"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          if (editing) updateTools((t) => ({ ...t, assets: t.assets.filter((x) => x.id !== editing.id) }));
          setConfirm(false);
          setEditing(null);
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.lg, gap: 4 },
  line: { fontSize: 15, fontWeight: '700' },
  dim: { color: colors.onStrong, opacity: 0.65, fontSize: 13 },
  split: { flexDirection: 'row', gap: space.md, marginTop: space.md, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)', paddingTop: space.md },
  splitValue: { color: colors.onStrong, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, minHeight: 56 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  value: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  fine: { ...type.sub, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
