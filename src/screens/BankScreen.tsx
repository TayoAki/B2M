import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../components/Account';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { StepUpSheet } from '../components/StepUpSheet';
import { Button, Card, Confirm, Label } from '../components/ui';
import { billFrom, expenseFrom, needsDecision, suggest, toReview, txnTime, type Suggestion } from '../lib/bank';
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

const money = (c: number, currency: string) => fmt(Math.abs(c), currency);

type PlanAction = 'use-pay' | 'update-bill' | 'add-bill' | 'spend' | 'keep';

/** A paycheck or bill that came in different from the plan, or a bill not in the plan yet. */
function PlanRow({ s, currency, onAction }: { s: Suggestion; currency: string; onAction: (a: PlanAction) => void }) {
  const amt = money(s.txn.amountCents, currency);
  let title: string;
  let body: string;
  let actions: { label: string; a: PlanAction; primary?: boolean }[];
  if (s.kind === 'paycheck') {
    title = `Paycheck · ${amt}`;
    body = `Came in ${day(s.txn.date)}. Your plan expects ${money(s.planned ?? 0, currency)} for this paycheck.`;
    actions = [{ label: `Use ${amt}`, a: 'use-pay', primary: true }, { label: 'Keep plan', a: 'keep' }];
  } else if (s.bill) {
    title = `${s.bill.name} · ${amt}`;
    body = `Paid ${day(s.txn.date)}. Your bill says ${money(s.bill.amountCents, currency)}.`;
    actions = s.bill.debt ? [{ label: 'OK', a: 'keep', primary: true }] : [{ label: `Update to ${amt}`, a: 'update-bill', primary: true }, { label: 'Keep', a: 'keep' }];
  } else {
    title = `${s.txn.name} · ${amt}`;
    body = `Paid ${day(s.txn.date)}. Looks like a bill that is not in your plan yet.`;
    actions = [{ label: 'Add as a bill', a: 'add-bill', primary: true }, { label: 'It was spending', a: 'spend' }, { label: 'Skip', a: 'keep' }];
  }
  return (
    <View style={styles.row} testID={`bank-plan-${s.txn.name}`}>
      <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={[type.sub, { fontSize: 13 }]}>{body}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {actions.map((x) => (
          <Pressable
            key={x.label}
            testID={`bank-${x.a}-${s.txn.name}`}
            accessibilityRole="button"
            onPress={() => onAction(x.a)}
            style={[styles.smallBtn, x.primary ? styles.addBtn : { borderWidth: 1.5, borderColor: colors.line }]}
          >
            <Text style={{ color: x.primary ? colors.onStrong : colors.ink, fontWeight: '700' }}>{x.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const MATCHED: Record<string, { icon: React.ComponentProps<typeof Ionicons>['name']; say: (s: Suggestion) => string }> = {
  logged: { icon: 'git-compare-outline', say: (s) => `Matched to "${s.logged?.note || categoryById(s.logged?.category ?? 'other').label}" you logged` },
  paycheck: { icon: 'cash-outline', say: () => 'Paycheck, as planned' },
  bill: { icon: 'receipt-outline', say: (s) => `${s.bill?.name ?? 'Bill'} paid` },
  transfer: { icon: 'swap-horizontal-outline', say: () => 'Transfer between your accounts, not spending' },
  'card-payment': { icon: 'card-outline', say: () => 'Card payment: its purchases are counted one by one' },
  refund: { icon: 'arrow-undo-outline', say: () => 'Money back' },
  income: { icon: 'arrow-down-circle-outline', say: () => 'Money in' },
};

/** Something the bank sent that already fits the plan. */
function MatchedRow({ s, currency, onCount }: { s: Suggestion; currency: string; onCount: () => void }) {
  const m = MATCHED[s.logged ? 'logged' : s.kind] ?? MATCHED.income;
  const canCount = s.kind === 'transfer' || s.kind === 'card-payment';
  return (
    <View style={[styles.row, { flexDirection: 'row', alignItems: 'center', gap: space.sm }]} testID={`bank-matched-${s.txn.name}`}>
      <Ionicons name={m.icon} size={20} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '700', fontSize: 15 }]} numberOfLines={1}>
          {s.txn.name} · {money(s.txn.amountCents, currency)}
        </Text>
        <Text style={[type.sub, { fontSize: 13 }]}>
          {day(s.txn.date)} · {m.say(s)}
        </Text>
      </View>
      {canCount ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Count ${s.txn.name} as spending`} onPress={onCount} style={styles.smallBtn} hitSlop={6}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>Count it</Text>
        </Pressable>
      ) : (
        <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
      )}
    </View>
  );
}

/** Connect a bank with Plaid, see balances, and turn bank transactions into spending without counting anything twice. */
export function BankScreen() {
  const { state, addExpense, updateExpense, updateSettings, saveBill } = useStore();
  const { status } = useAccount();
  const currency = state.settings.currency;
  const [bank, setBank] = useState<Api.BankState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [matched, setMatched] = useState<Suggestion[]>([]);
  const [showMatched, setShowMatched] = useState(false);
  const [removing, setRemoving] = useState<Api.BankItem | null>(null);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  /** Remember a bill as paid, for the Bills screen. */
  const paid = useCallback(
    (list: Suggestion[]) => {
      const withBill = list.filter((x) => x.bill);
      if (!withBill.length) return;
      const next = { ...(latest.current.settings.billsPaid ?? {}) };
      for (const x of withBill) next[x.bill!.id] = { at: txnTime(x.txn), cents: Math.abs(x.txn.amountCents) };
      updateSettings({ billsPaid: next });
    },
    [updateSettings],
  );

  /**
   * Sort what the bank sent against the plan. Confirmed quietly and listed under "Matched": spending
   * already logged, bills paid at their amount, a paycheck as planned, transfers, card payments and
   * other money in. What needs a decision stays: new spending, a paycheck or bill that came in
   * different, and payments that look like a bill not in the plan yet.
   */
  const absorb = useCallback(
    (b: Api.BankState) => {
      const cur = latest.current;
      const all = suggest(cur, b.inbox);
      const auto = all.filter((x) => !needsDecision(x));
      for (const x of auto) if (x.logged) updateExpense({ ...x.logged, bankId: x.txn.id });
      paid(auto);
      if (auto.length) {
        Api.markHandled(auto.map((x) => x.txn.id)).catch(() => {});
        setMatched((m) => [...auto, ...m.filter((y) => !auto.some((x) => x.txn.id === y.txn.id))]);
      }
      if (b.items.length && !latest.current.settings.bankConnected) updateSettings({ bankConnected: true });
      const done = new Set(auto.map((x) => x.txn.id));
      setBank({ ...b, inbox: b.inbox.filter((t) => !done.has(t.id)) });
    },
    [updateExpense, paid, updateSettings],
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

  const all = useMemo(() => suggest(state, bank?.inbox ?? []), [state, bank]);
  // Only what happened since you started with Leftover: older paychecks and purchases are not yours to sort out.
  const { fresh, plan } = toReview(state, all);
  // Several new purchases: one summary with Add all first; the list only when asked for.
  const [reviewing, setReviewing] = useState(false);

  /** Done with these: drop them from the inbox here and on the server. */
  const done = (list: Suggestion[]) => {
    const ids = new Set(list.map((x) => x.txn.id));
    Api.markHandled([...ids]).catch(() => {});
    setBank((b) => (b ? { ...b, inbox: b.inbox.filter((t) => !ids.has(t.id)) } : b));
  };
  const handle = (list: Suggestion[], add: boolean, cat?: string) => {
    for (const x of list) if (add) addExpense(expenseFrom(x, cat ?? x.category));
    if (add) haptic.success();
    else haptic.select();
    done(list);
  };
  const countAsSpending = (x: Suggestion) => {
    addExpense(expenseFrom(x));
    haptic.success();
    setMatched((m) => m.filter((y) => y.txn.id !== x.txn.id));
  };
  const planAction = (x: Suggestion, action: 'use-pay' | 'update-bill' | 'add-bill' | 'spend' | 'keep') => {
    const amt = Math.abs(x.txn.amountCents);
    if (action === 'use-pay' && x.cycle) updateSettings({ paychecks: { ...(state.settings.paychecks ?? {}), [String(x.cycle)]: amt } });
    if (action === 'update-bill' && x.bill && !x.bill.debt) saveBill({ ...x.bill, amountCents: amt });
    if (action === 'add-bill') saveBill(billFrom(x));
    if (action === 'spend') addExpense(expenseFrom(x));
    if (x.bill && (action === 'update-bill' || action === 'keep')) paid([x]);
    if (action === 'keep') haptic.select();
    else haptic.success();
    if (action !== 'keep' && action !== 'spend') setMatched((m) => [x, ...m]);
    done([x]);
  };

  /** Two-step verification before a bank action; resolves true once confirmed. */
  const [stepUp, setStepUp] = useState<{ reason: string; resolve: (ok: boolean) => void } | null>(null);
  const confirmIt = (reason: string) => new Promise<boolean>((resolve) => setStepUp({ reason, resolve }));

  const connect = async () => {
    setError('');
    if (!(await confirmIt('Confirm it is you before connecting a bank.'))) return;
    setBusy('connect');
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
          <MascotSays compact mood="happy" message="I'll catch purchases you forgot to log." />
          <Card style={{ gap: space.sm }}>
            {[
              ['eye-outline', 'Read only. Leftover can never move money.'],
              ['git-compare-outline', 'Nothing counts twice.'],
              ['lock-closed-outline', 'Through Plaid. We never see your bank login.'],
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
          {fresh.length > 1 && !reviewing ? (
            <Card testID="bank-summary" style={{ gap: space.sm }}>
              <Text style={type.h2}>
                {fresh.length} purchases to add · {fmt(fresh.reduce((t, x) => t + x.txn.amountCents, 0), currency, { trim: true })}
              </Text>
              <Text style={type.sub}>{[...new Set(fresh.map((x) => x.txn.name))].slice(0, 3).join(', ')}{fresh.length > 3 ? ' and more' : ''}</Text>
              <Button testID="bank-add-all" title={`Add all ${fresh.length}`} onPress={() => handle(fresh, true)} />
              <Button testID="bank-review" title="Review one by one" variant="ghost" onPress={() => setReviewing(true)} />
            </Card>
          ) : fresh.length ? (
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
            <Card style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', display: plan.length ? 'none' : 'flex' }}>
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
              <Text testID="bank-all-done" style={[type.body, { flex: 1 }]}>
                You are all caught up. New purchases show up here after your bank posts them.
              </Text>
            </Card>
          )}

          {plan.length ? (
            <View style={{ gap: space.sm }}>
              <Label>Check against your plan</Label>
              {plan.filter((x) => x.kind === 'bill' && !x.bill).length > 1 ? (
                <Button
                  testID="bank-add-all-bills"
                  title={`Add all ${plan.filter((x) => x.kind === 'bill' && !x.bill).length} as bills`}
                  onPress={() => plan.filter((x) => x.kind === 'bill' && !x.bill).forEach((x) => planAction(x, 'add-bill'))}
                />
              ) : null}
              <Card style={{ gap: 2, paddingVertical: 6 }}>
                {plan.map((x, i) => (
                  <View key={x.txn.id} style={i ? { borderTopWidth: 1, borderTopColor: colors.line } : null}>
                    <PlanRow s={x} currency={currency} onAction={(a) => planAction(x, a)} />
                  </View>
                ))}
              </Card>
            </View>
          ) : null}

          {matched.length ? (
            <View style={{ gap: space.sm }}>
              <Pressable
                testID="bank-matched-toggle"
                accessibilityRole="button"
                accessibilityState={{ expanded: showMatched }}
                onPress={() => setShowMatched((v) => !v)}
                style={[styles.matchedHead, showMatched && { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
              >
                <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
                <Text style={[type.body, { flex: 1, fontWeight: '700' }]}>
                  {matched.length} already counted in your plan
                </Text>
                <Text style={{ color: colors.accent, fontWeight: '700' }}>{showMatched ? 'Hide' : 'Show'}</Text>
              </Pressable>
              <Card style={{ gap: 2, paddingVertical: 6, display: showMatched ? 'flex' : 'none' }}>
                {matched.slice(0, 30).map((x, i) => (
                  <View key={x.txn.id} style={i ? { borderTopWidth: 1, borderTopColor: colors.line } : null}>
                    <MatchedRow s={x} currency={currency} onCount={() => countAsSpending(x)} />
                  </View>
                ))}
              </Card>
              {showMatched ? (
                <Text style={[type.sub, { fontSize: 13 }]}>Already in your plan, so not added again.</Text>
              ) : null}
            </View>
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
      <Text style={[type.sub, { fontSize: 12 }]}>Data from Plaid. Removing a bank deletes what was saved from it.</Text>
      <StepUpSheet
        visible={!!stepUp}
        reason={stepUp?.reason ?? ''}
        onDone={(ok) => {
          stepUp?.resolve(ok);
          setStepUp(null);
        }}
      />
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
          if (!(await confirmIt(`Confirm it is you before removing ${item.institution}.`))) return;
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
  matchedHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: colors.card },
});
