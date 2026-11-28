import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useHouseholdSync } from '../components/HouseholdBridge';
import { SharedNotes } from '../components/SharedNotes';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, CategoryIcon, Card, Confirm, Field, Label, Money } from '../components/ui';
import { centsToInput, cycleBounds, featuresOf, fmt, parseCents, shortDate } from '../lib/budget';
import { categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { addEvent, createHousehold, deleteHousehold, inviteCode, inviteLinks, joinHousehold } from '../lib/household';
import { householdView, myShare, type Household } from '../lib/householdData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

/** Opens the share sheet with the invite, or copies the code where there is none. */
async function shareInvite(h: Household): Promise<'shared' | 'copied' | null> {
  const code = inviteCode(h);
  const links = inviteLinks(h);
  const message = `Join our shared budget in Leftover. Tap to join:\n${links.app}\n\nNo app yet? Open ${links.web}\n\nOr in Leftover, go to Budget together, tap "I have an invite code" and paste:\n${code}`;
  try {
    if (Platform.OS === 'web') {
      const nav = globalThis.navigator as Navigator | undefined;
      if (nav?.share) await nav.share({ text: message });
      else {
        await nav?.clipboard?.writeText(code);
        return 'copied';
      }
    } else await Share.share({ message });
    return 'shared';
  } catch {
    // Cancelled; nothing to do.
  }
  return null;
}

export function TogetherScreen() {
  const { state } = useStore();
  return state.household ? <Shared /> : <Start />;
}

function Start() {
  const { code: linkCode } = useLocalSearchParams<{ code?: string }>();
  const { state, updateHousehold, updateSettings } = useStore();
  const ended = state.settings.householdEndedAt;
  const [mode, setMode] = useState<'start' | 'join'>(linkCode || state.settings.pendingInvite ? 'join' : 'start');
  const [name, setName] = useState('');
  const [code, setCode] = useState(linkCode ?? state.settings.pendingInvite ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const h = mode === 'join' ? await joinHousehold(code, name) : await createHousehold(name);
      updateHousehold(() => h);
      // Starting one goes straight to sending the invite.
      if (mode === 'start') shareInvite(h).catch(() => {});
      // Joining turns the feature on and uses up any invite that was waiting.
      updateSettings({ householdEndedAt: undefined, pendingInvite: undefined, features: { ...featuresOf(state.settings), together: true } });
      haptic.success();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RouteSheet
      title="Budget together"
      footer={
        <Button
          testID="together-go"
          title={busy ? 'One moment…' : mode === 'join' ? 'Join' : 'Start and send invite'}
          disabled={busy || !name.trim() || (mode === 'join' && code.trim().length < 20)}
          onPress={go}
        />
      }
    >
      {ended ? (
        <Card testID="together-ended" style={{ backgroundColor: colors.coralSoft }}>
          <Text style={type.body}>Your shared budget was deleted, so it is no longer on this phone. Your own budget is untouched.</Text>
        </Card>
      ) : null}
      <MascotSays compact mood="wave" message={mode === 'join' ? 'Join your partner. Your own budget stays private.' : 'Share what you spend together. Your own budgets stay private.'} />
      <Card style={{ gap: space.sm }}>
        {[
          ['people-outline', 'Shows on both phones, with who owes who.'],
          ['lock-closed-outline', 'Encrypted. Only you two can read it.'],
        ].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Ionicons name={icon as never} size={22} color={colors.accent} />
            <Text style={[type.body, { flex: 1, fontSize: 15 }]}>{text}</Text>
          </View>
        ))}
      </Card>
      <View style={{ gap: space.md }}>
        <Field testID="together-name" label="Your first name" value={name} onChangeText={setName} placeholder="Jordan" maxLength={20} />
        {mode === 'join' ? (
          <Field
            testID="together-code"
            label="Invite code"
            value={code}
            onChangeText={setCode}
            placeholder="Paste the code your partner sent"
            autoCapitalize="none"
            autoCorrect={false}
            style={{ fontSize: 14 }}
          />
        ) : null}
        {error ? <Text style={[type.sub, { color: colors.coral }]}>{error}</Text> : null}
        <Text testID={mode === 'join' ? 'together-switch' : 'together-join'} onPress={() => setMode(mode === 'join' ? 'start' : 'join')} style={styles.link}>
          {mode === 'join' ? 'Start a new one instead' : 'I have an invite code'}
        </Text>
      </View>
    </RouteSheet>
  );
}

function Shared() {
  const { state, updateHousehold } = useStore();
  const { sync, syncing } = useHouseholdSync();
  const h = state.household!;
  const v = householdView(h);
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const partner = v.partnerName ?? 'your partner';
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);
  const [budget, setBudget] = useState(v.budgetCents ? centsToInput(v.budgetCents) : '');
  const [editingBudget, setEditingBudget] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Shared spending this month against the shared budget.
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const spentMonth = v.expenses.filter((x) => x.ts >= monthStart).reduce((t, x) => t + x.amountCents, 0);
  const code = inviteCode(h);
  const myCycle = cycleBounds(now, state.settings.pay);
  const mineThisPaycheck = v.expenses.filter((x) => x.ts >= myCycle.start.getTime() && x.ts < myCycle.end.getTime()).reduce((t, x) => t + myShare(x, h.me), 0);

  const share = async () => {
    if ((await shareInvite(h)) === 'copied') setCopied(true);
  };

  return (
    <RouteSheet title={v.partnerName ? `You and ${v.partnerName}` : 'Budget together'}>
      {!v.partnerId ? (
        <Card testID="together-invite" style={{ gap: space.sm }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Invite your partner</Text>
          <Text style={type.sub}>Send them this code. When they join, you both see the same shared spending.</Text>
          <Text testID="together-code-text" selectable style={styles.code}>
            {code}
          </Text>
          <Button testID="together-share" title={copied ? 'Copied' : 'Send the invite'} onPress={share} />
          <Text style={[type.sub, { fontSize: 12 }]}>Anyone with this code can see and add shared spending, so only send it to them.</Text>
        </Card>
      ) : null}

      <View style={styles.hero}>
        <Text style={[type.label, { color: colors.lime }]}>{v.balance === 0 ? 'All square' : v.balance > 0 ? `${partner} owes you` : `You owe ${partner}`}</Text>
        <View testID="together-balance">
          <Money cents={Math.abs(v.balance)} currency={currency} size={44} color={colors.onStrong} />
        </View>
        <Text style={styles.dim}>Your share this paycheck: {money(mineThisPaycheck)}, already in your daily number.</Text>
        {v.balance !== 0 && v.partnerId ? (
          <Pressable testID="together-settle" accessibilityRole="button" onPress={() => setSettling(true)} style={styles.settle}>
            <Text style={{ color: colors.onStrong, fontWeight: '700', fontSize: 15 }}>Settle up</Text>
          </Pressable>
        ) : null}
      </View>

      <SharedNotes />

      <View style={{ gap: space.sm }}>
        <Label>Shared budget this month</Label>
        <Card style={{ gap: space.sm }}>
          {v.budgetCents && !editingBudget ? (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[type.body, { fontWeight: '700' }]}>
                  {money(spentMonth)} of {money(v.budgetCents)}
                </Text>
                <Text testID="together-left" style={[type.body, { fontWeight: '700', color: spentMonth > v.budgetCents ? colors.coral : colors.accent }]}>
                  {spentMonth > v.budgetCents ? `${money(spentMonth - v.budgetCents)} over` : `${money(v.budgetCents - spentMonth)} left`}
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.min(100, (spentMonth / v.budgetCents) * 100)}%` }, spentMonth > v.budgetCents && { backgroundColor: colors.coral }]} />
              </View>
              <Text onPress={() => setEditingBudget(true)} style={[styles.link, { textAlign: 'left', paddingVertical: 4 }]}>
                Change it
              </Text>
            </>
          ) : (
            <View style={{ gap: space.sm }}>
              <Text style={type.sub}>Agree on a number for groceries, dates and home things, and both see what is left.</Text>
              <Field testID="together-budget" label="Each month" prefix={currency} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" placeholder="800" />
              <Button
                testID="together-budget-save"
                title="Save"
                disabled={parseCents(budget) <= 0}
                onPress={() => {
                  updateHousehold((x) => (x ? addEvent(x, { k: 'budget', cents: parseCents(budget) } as never) : x));
                  setEditingBudget(false);
                  haptic.success();
                }}
              />
            </View>
          )}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>Shared spending</Label>
          <Pressable testID="together-add" accessibilityRole="button" onPress={() => router.push({ pathname: '/expense', params: { shared: '1' } })} style={styles.addBtn}>
            <Ionicons name="add" size={18} color={colors.accent} />
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        </View>
        <Card style={{ paddingVertical: 4 }}>
          {v.expenses.length === 0 ? (
            <Text style={[type.sub, { paddingVertical: space.md }]}>Nothing shared yet. When you add spending, switch on Shared and it lands here for both of you.</Text>
          ) : (
            v.expenses.slice(0, 40).map((x, i) => {
              const c = categoryById(x.category);
              const mine = x.paidBy === h.me;
              return (
                <Pressable
                  key={x.id}
                  testID={`together-x-${x.note || c.label}`}
                  accessibilityRole="button"
                  onLongPress={() => setRemoving(x.id)}
                  onPress={() => setRemoving(x.id)}
                  style={[styles.row, i < Math.min(40, v.expenses.length) - 1 && styles.border]}
                >
                  <CategoryIcon category={c} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
                      {x.note || c.label}
                    </Text>
                    <Text style={[type.sub, { fontSize: 13 }]}>
                      {mine ? 'You paid' : `${v.members.get(x.paidBy) ?? partner} paid`} · {shortDate(new Date(x.ts))} · your share {money(myShare(x, h.me))}
                    </Text>
                  </View>
                  <Text style={styles.amount}>{money(x.amountCents)}</Text>
                </Pressable>
              );
            })
          )}
        </Card>
      </View>

      <Pressable testID="together-sync" accessibilityRole="button" onPress={sync} style={styles.syncRow}>
        <Ionicons name={h.error ? 'cloud-offline-outline' : 'lock-closed-outline'} size={16} color={h.error ? colors.coral : colors.sub} />
        <Text style={[type.sub, { fontSize: 13 }, h.error && { color: colors.coral }]}>
          {syncing
            ? 'Syncing…'
            : h.error
              ? `${h.error} Tap to try again.`
              : h.syncedAt
                ? `Encrypted and synced ${new Date(h.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : 'Waiting to sync'}
          {v.pendingCount && !syncing ? ` · ${v.pendingCount} waiting to send` : ''}
        </Text>
      </Pressable>
      {v.partnerId ? (
        <Text testID="together-show-code" onPress={share} style={styles.link}>
          Send the invite code again
        </Text>
      ) : null}
      <Text testID="together-leave" onPress={() => setLeaving(true)} style={[styles.link, { color: colors.coral }]}>
        Leave the shared budget
      </Text>
      <Text testID="together-delete" onPress={() => setDeleting(true)} style={[styles.link, { color: colors.coral, paddingTop: 0 }]}>
        Delete it for both of us
      </Text>

      <Confirm
        visible={settling}
        title="Settle up?"
        message={
          v.balance > 0
            ? `Mark that ${partner} paid you ${money(v.balance)}. Do the actual transfer in your bank app.`
            : `Mark that you paid ${partner} ${money(-v.balance)}. Do the actual transfer in your bank app.`
        }
        confirmLabel="Mark as settled"
        onCancel={() => setSettling(false)}
        onConfirm={() => {
          setSettling(false);
          const amt = Math.abs(v.balance);
          const from = v.balance > 0 ? v.partnerId! : h.me;
          const to = v.balance > 0 ? h.me : v.partnerId!;
          updateHousehold((x) => (x ? addEvent(x, { k: 'settle', amountCents: amt, from, to } as never) : x));
          haptic.success();
        }}
      />
      <Confirm
        visible={!!removing}
        title="Remove this shared expense?"
        message="It comes off both phones, and off your share."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const id = removing!;
          setRemoving(null);
          updateHousehold((x) => (x ? addEvent(x, { k: 'delete', id } as never) : x));
        }}
      />
      {deleteError ? <Text style={[type.sub, { color: colors.coral, textAlign: 'center' }]}>{deleteError}</Text> : null}
      <Confirm
        visible={deleting}
        title="Delete it for both of you?"
        message={`The shared spending, notes and settle-ups are deleted from our server and from ${partner === 'your partner' ? 'both phones' : `your phone and ${partner}'s`} the next time it syncs. This cannot be undone.`}
        confirmLabel="Delete for both"
        onCancel={() => setDeleting(false)}
        onConfirm={async () => {
          setDeleting(false);
          try {
            await deleteHousehold(h);
            updateHousehold(() => null);
          } catch (e) {
            setDeleteError(e instanceof Error ? `${e.message} Nothing was deleted.` : 'Could not delete right now. Nothing was deleted.');
          }
        }}
      />
      <Confirm
        visible={leaving}
        title="Leave the shared budget?"
        message="Shared spending leaves this phone and stops counting in your daily number. Your partner keeps their copy. You can join again with the invite code."
        confirmLabel="Leave"
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          updateHousehold(() => null);
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.accent, fontWeight: '700', fontSize: 15, textAlign: 'center', paddingVertical: 12 },
  code: { fontSize: 15, fontWeight: '700', color: colors.ink, backgroundColor: colors.chip, borderRadius: radius.md, padding: space.md, fontVariant: ['tabular-nums'] },
  hero: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.lg, gap: 4 },
  dim: { color: colors.onStrong, opacity: 0.65, fontSize: 13 },
  settle: { marginTop: space.sm, minHeight: 44, borderRadius: radius.pill, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, minHeight: 56 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  amount: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: space.xs, marginVertical: -10 },
  addText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  syncRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
});
