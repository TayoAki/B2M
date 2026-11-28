import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../components/Account';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Confirm, Label } from '../components/ui';
import { expenseFrom, suggest, type Suggestion } from '../lib/bank';
import * as Api from '../lib/bankApi';
import { fmt, shortDate } from '../lib/budget';
import { activeCategories, categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const day = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return shortDate(new Date(y, m - 1, dd));
};

function NewRow({ s, currency, onAdd, onSkip }: { s: Suggestion; currency: string; onAdd: (cat: string) => void; onSkip: () => void }) {
  const [cat, setCat] = useState(s.category);
  const [picking, setPicking] = useState(false);
  const c = categoryById(cat);
  return (
    <View style={styles.row} testID={`bank-txn-${s.txn.name}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>
            {s.txn.name}
          </Text>
          <Text style={[type.sub, { fontSize: 13 }]} numberOfLines={1}>
            {day(s.txn.date)} · {s.txn.account}
          </Text>
        </View>
        <Text style={[type.body, { fontWeight: '800', fontVariant: ['tabular-nums'] }]}>{fmt(s.txn.amountCents, currency)}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Category: ${c.label}. Change`} onPress={() => setPicking((p) => !p)} style={[styles.chip, { borderColor: c.color }]}>
          <Ionicons name={c.icon} size={14} color={c.color} />
          <Text style={[styles.chipText, { color: colors.ink }]}>{c.label}</Text>
          <Ionicons name={picking ? 'chevron-up' : 'chevron-down'} size={14} color={colors.sub} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable testID={`bank-skip-${s.txn.name}`} accessibilityRole="button" accessibilityLabel={`Skip ${s.txn.name}`} onPress={onSkip} style={styles.smallBtn}>
          <Text style={{ color: colors.sub, fontWeight: '700' }}>Skip</Text>
        </Pressable>
        <Pressable testID={`bank-add-${s.txn.name}`} accessibilityRole="button" accessibilityLabel={`Add ${s.txn.name}`} onPress={() => onAdd(cat)} style={[styles.smallBtn, styles.addBtn]}>
          <Text style={{ color: colors.onStrong, fontWeight: '800' }}>Add</Text>
        </Pressable>
      </View>
      {picking ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {activeCategories().map((x) => (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              accessibilityState={{ selected: x.id === cat }}
              onPress={() => {
                haptic.select();
                setCat(x.id);
                setPicking(false);
              }}
              style={[styles.chip, x.id === cat && { backgroundColor: colors.chip, borderColor: x.color }]}
            >
              <Ionicons name={x.icon} size={14} color={x.color} />
              <Text style={styles.chipText}>{x.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Connect a bank with Plaid, see balances, and turn bank transactions into spending without counting anything twice. */
export function BankScreen() {
  const { state, addExpense, updateExpense } = useStore();
  const { status } = useAccount();
  const currency = state.settings.currency;
  const [bank, setBank] = useState<Api.BankState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState({ linked: 0, left: [] as Suggestion[] });
  const [removing, setRemoving] = useState<Api.BankItem | null>(null);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  /**
   * Sort what the bank sent: purchases already logged by hand are linked, and bills, transfers and
   * deposits are left out, both quietly. Only new spending stays in the inbox for a decision.
   */
  const absorb = useCallback(
    (b: Api.BankState) => {
      const all = suggest(latest.current, b.inbox);
      const auto = all.filter((x) => x.logged || x.kind !== 'spend');
      for (const x of auto) if (x.logged) updateExpense({ ...x.logged, bankId: x.txn.id });
      if (auto.length) {
        Api.markHandled(auto.map((x) => x.txn.id)).catch(() => {});
        setSummary((m) => ({ linked: m.linked + auto.filter((x) => x.logged).length, left: [...m.left, ...auto.filter((x) => !x.logged)] }));
      }
      const done = new Set(auto.map((x) => x.txn.id));
      setBank({ ...b, inbox: b.inbox.filter((t) => !done.has(t.id)) });
    },
    [updateExpense],
  );

  const load = useCallback(
    async (sync: boolean) => {
      try {
        absorb(sync ? await Api.syncBank() : await Api.getBank());
        setError('');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not reach your bank connection.');
      }
    },
    [absorb],
  );

  useEffect(() => {
    if (status !== 'signed-in') return;
    // What is saved shows at once; then ask the bank for anything new.
    const t = setTimeout(() => load(false).then(() => load(true)), 0);
    return () => clearTimeout(t);
  }, [status, load]);

  const fresh = useMemo(() => suggest(state, bank?.inbox ?? []).filter((x) => !x.logged && x.kind === 'spend'), [state, bank]);

  const handle = (list: Suggestion[], add: boolean, cat?: string) => {
    for (const x of list) if (add) addExpense(expenseFrom(x, cat ?? x.category));
    if (add) haptic.success();
    else haptic.select();
    const ids = new Set(list.map((x) => x.txn.id));
    Api.markHandled([...ids]).catch(() => {});
    setBank((b) => (b ? { ...b, inbox: b.inbox.filter((t) => !ids.has(t.id)) } : b));
  };

  const connect = async () => {
    setBusy('connect');
    setError('');
    try {
      const token = await Api.linkToken();
      let open: typeof import('../lib/plaidLink').openPlaidLink;
      try {
        open = (await import('../lib/plaidLink')).openPlaidLink;
      } catch {
        throw new Error('Connecting a bank needs the full Leftover app from the App Store or TestFlight.');
      }
      const r = await open(token);
      if ('cancelled' in r) {
        if (r.error) setError(r.error);
        return;
      }
      setBusy('saving');
      absorb(await Api.exchange(r.publicToken, r.institution));
      haptic.success();
      setTimeout(() => load(true), 8000); // first transactions usually arrive within seconds
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect the bank.');
    } finally {
      setBusy(null);
    }
  };

  if (status !== 'signed-in')
    return (
      <RouteSheet title="Your bank">
        <MascotSays compact mood="wave" message="Sign in first, so your bank connection belongs to your account." />
        <Button title="Sign in" onPress={() => router.replace('/account')} />
      </RouteSheet>
    );

  if (bank && !bank.configured)
    return (
      <RouteSheet title="Your bank">
        <Card>
          <Text style={type.body}>Bank connections are not available yet. Everything else works as usual.</Text>
        </Card>
      </RouteSheet>
    );

  return (
    <RouteSheet title="Your bank">
      {!bank ? (
        <ActivityIndicator color={colors.ink} style={{ marginTop: space.xl }} />
      ) : bank.items.length === 0 ? (
        <>
          <MascotSays compact mood="happy" message="Connect your bank and I'll catch purchases you forgot to log. Your number still comes from your plan, so nothing counts twice." />
          <Card style={{ gap: space.sm }}>
            {[
              ['eye-outline', 'Read only. Leftover can never move money.'],
              ['git-compare-outline', 'Purchases you already logged are matched, not added again.'],
              ['home-outline', 'Rent, bills, transfers and paychecks are left out: they are already in your plan.'],
              ['lock-closed-outline', 'Connected through Plaid. Your bank login is never shared with us.'],
            ].map(([icon, t]) => (
              <View key={t} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                <Ionicons name={icon as 'eye-outline'} size={18} color={colors.accent} style={{ marginTop: 2 }} />
                <Text style={[type.body, { flex: 1, fontSize: 15 }]}>{t}</Text>
              </View>
            ))}
          </Card>
          <Button testID="bank-connect" title={busy ? 'Connecting…' : 'Connect a bank'} disabled={!!busy} onPress={connect} />
        </>
      ) : (
        <>
          {fresh.length ? (
            <View style={{ gap: space.sm }}>
              <Label>From your bank · {fresh.length} to review</Label>
              <Card style={{ gap: 2, paddingVertical: 6 }}>
                {fresh.slice(0, 40).map((s, i) => (
                  <View key={s.txn.id} style={i ? { borderTopWidth: 1, borderTopColor: colors.line } : null}>
                    <NewRow s={s} currency={currency} onAdd={(cat) => handle([s], true, cat)} onSkip={() => handle([s], false)} />
                  </View>
                ))}
              </Card>
              {fresh.length > 1 ? <Button testID="bank-add-all" title={`Add all ${fresh.length}`} variant="ghost" onPress={() => handle(fresh, true)} /> : null}
            </View>
          ) : (
            <Card style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
              <Text testID="bank-all-done" style={[type.body, { flex: 1 }]}>
                You are all caught up. New purchases show up here after your bank posts them.
              </Text>
            </Card>
          )}

          {summary.linked || summary.left.length ? (
            <Text style={[type.sub, { fontSize: 13 }]}>
              {[summary.linked ? `Matched ${summary.linked} you already logged.` : '', summary.left.length ? `Left out ${summary.left.length} bills, transfers and deposits.` : ''].filter(Boolean).join(' ')}
            </Text>
          ) : null}

          <View style={{ gap: space.sm }}>
            <Label>Connected</Label>
            {bank.items.map((item) => (
              <Card key={item.id} style={{ gap: space.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Ionicons name="business-outline" size={20} color={colors.accent} />
                  <Text style={[type.h2, { fontSize: 17, flex: 1 }]}>{item.institution}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.institution}`} onPress={() => setRemoving(item)} hitSlop={8}>
                    <Text style={{ color: colors.coral, fontWeight: '700' }}>Remove</Text>
                  </Pressable>
                </View>
                {item.status !== 'ok' ? (
                  <Text style={{ color: colors.coral, fontWeight: '600' }}>
                    {item.status === 'login' ? 'Your bank needs you to sign in again. Remove it and connect it again.' : item.error || 'This connection has a problem.'}
                  </Text>
                ) : null}
                {item.accounts.map((a) => (
                  <View key={a.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                    <Text style={[type.body, { flex: 1, fontSize: 15 }]} numberOfLines={1}>
                      {a.name}
                      {a.mask ? ` ••${a.mask}` : ''}
                    </Text>
                    <Text style={[type.body, { fontSize: 15, fontVariant: ['tabular-nums'] }]}>
                      {a.current === null ? '–' : `${a.type === 'credit' ? 'Owe ' : ''}${fmt(a.type === 'credit' ? a.current : (a.available ?? a.current), currency)}`}
                    </Text>
                  </View>
                ))}
              </Card>
            ))}
            <Button testID="bank-connect" title={busy ? 'Connecting…' : 'Connect another bank'} variant="ghost" disabled={!!busy} onPress={connect} />
          </View>
        </>
      )}
      {error ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
      <Text style={[type.sub, { fontSize: 12 }]}>Bank data comes from Plaid. Remove a bank here to stop it syncing and delete what was saved from it.</Text>
      <Confirm
        visible={!!removing}
        title={`Remove ${removing?.institution ?? 'this bank'}?`}
        message="It stops syncing and its saved transactions and balances are deleted. Spending you already added stays."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const item = removing;
          setRemoving(null);
          if (!item) return;
          try {
            absorb(await Api.removeBank(item.id));
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not remove it.');
          }
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  smallBtn: { minHeight: 40, minWidth: 56, paddingHorizontal: 12, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  addBtn: { backgroundColor: colors.strong },
});
