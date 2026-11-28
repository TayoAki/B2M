import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { closeRoute, RouteSheet, useDirty } from '../components/RouteSheet';
import { Button, Card, Confirm, Field, Label } from '../components/ui';
import { centsToInput, fmt, parseCents, shortDate, uid } from '../lib/budget';
import { CHANNEL_SUGGESTIONS, channelKey, Customer, CustomerStage, FREE_SOURCES, lifetimeValue, MoneyEntry, moveCustomer } from '../lib/business';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const STAGES: { id: CustomerStage; label: string }[] = [
  { id: 'sales', label: 'Sales' },
  { id: 'onboarding', label: 'Onboarding' },
  { id: 'fulfillment', label: 'Fulfillment' },
  { id: 'retention', label: 'Retention' },
];

export function LeadScreen() {
  const { id, referrer } = useLocalSearchParams<{ id?: string; referrer?: string }>();
  const { state, updateBusiness } = useStore();
  const b = state.business;
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const existing = b?.customers.find((c) => c.id === id) ?? null;

  const [name, setName] = useState(existing?.name ?? '');
  const [contact, setContact] = useState(existing?.contact ?? '');
  const [source, setSource] = useState(existing?.source ?? (referrer ? 'Referral' : ''));
  const [value, setValue] = useState(centsToInput(existing?.valueCents ?? b?.priceCents ?? 0));
  const [notes, setNotes] = useState(existing?.notes ?? (referrer ? `Referred by ${referrer}` : ''));
  const [payment, setPayment] = useState('');
  const [cost, setCost] = useState('');
  const [refund, setRefund] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = useDirty([name, contact, source, value, notes, payment, cost, refund]);

  if (!b) {
    return (
      <RouteSheet title="Lead">
        <Text style={type.body}>This works once your business is set up: its name, what you sell and a typical price.</Text>
        <Button testID="setup-business" title="Set up my business" onPress={() => router.replace('/business')} />
      </RouteSheet>
    );
  }

  const used = [...new Map(b.spends.map((s) => [channelKey(s.channel), s.channel.trim()])).values()];
  const sources = [...used, ...CHANNEL_SUGGESTIONS.filter((c) => !used.some((u) => channelKey(u) === channelKey(c)))].slice(0, 6).concat(FREE_SOURCES);
  const change = (fn: (c: Customer) => Customer) =>
    updateBusiness((x) => ({ ...x, customers: x.customers.map((c) => (c.id === existing!.id ? fn(c) : c)) }));

  const save = () => {
    const fields = { name: name.trim(), contact: contact.trim(), source: source || 'Other', valueCents: parseCents(value), notes: notes.trim() };
    if (existing) change((c) => ({ ...c, ...fields }));
    else
      updateBusiness((x) => ({
        ...x,
        customers: [
          ...x.customers,
          { id: uid(), ...fields, stage: 'sales', createdAt: Date.now(), done: [], payments: [], costs: [] },
        ],
      }));
    haptic.success();
    closeRoute();
  };

  const addEntry = (kind: 'payments' | 'costs', text: string, reset: () => void, isRefund = false) => {
    const cents = parseCents(text);
    if (cents <= 0 || !existing) return;
    const entry: MoneyEntry = {
      id: uid(),
      amountCents: isRefund ? -cents : cents,
      ts: Date.now(),
      note: isRefund ? 'Refund' : kind === 'payments' ? 'Payment' : 'Delivery cost',
    };
    change((c) => ({ ...c, [kind]: [...c[kind], entry] }));
    haptic.success();
    reset();
  };

  const cur = existing;
  const delivered = cur ? cur.costs.reduce((s, x) => s + x.amountCents, 0) : 0;

  return (
    <RouteSheet
      dirty={dirty}
      title={cur ? cur.name : 'New lead'}
      footer={<Button testID="save-lead" title={cur ? 'Save' : 'Add lead'} disabled={!name.trim()} onPress={save} />}
    >
      {cur ? (
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Box label="Paid so far" value={money(lifetimeValue(cur))} />
            <Box label="Kept after delivery" value={money(lifetimeValue(cur) - delivered)} />
          </View>
          <View style={{ gap: space.xs }}>
            <Label>{cur.stage === 'lost' ? 'Marked as lost' : 'Stage'}</Label>
            <View style={styles.track}>
              {STAGES.map((s, i) => {
                const at = STAGES.findIndex((x) => x.id === cur.stage);
                const on = i <= at;
                return (
                  <Pressable
                    key={s.id}
                    testID={`stage-${s.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Move to ${s.label}`}
                    onPress={() => {
                      haptic.select();
                      change((c) => moveCustomer(c, s.id));
                    }}
                    style={[styles.stage, on && styles.stageOn]}
                  >
                    <Text style={[styles.stageText, on && { color: colors.onAccent }]} numberOfLines={1}>
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[type.sub, { fontSize: 13 }]}>
              Added {shortDate(new Date(cur.createdAt))}
              {cur.wonAt ? ` · won ${shortDate(new Date(cur.wonAt))}` : ''}
              {cur.deliveredAt ? ` · delivered ${shortDate(new Date(cur.deliveredAt))}` : ''}
            </Text>
          </View>
        </Card>
      ) : null}

      <Field label="Name" value={name} onChangeText={setName} placeholder="Jasmine Carter" autoFocus={!cur} testID="lead-name" maxLength={40} />
      <Field label="Phone or email" value={contact} onChangeText={setContact} placeholder="Optional" maxLength={60} />
      <View style={{ gap: space.xs }}>
        <Label>Where did they find you?</Label>
        <View style={styles.chips}>
          {sources.map((s) => (
            <Pressable
              key={s}
              testID={`source-${s}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: source === s }}
              onPress={() => {
                haptic.select();
                setSource(s);
              }}
              style={[styles.chip, source === s && styles.chipOn]}
            >
              <Text style={[styles.chipText, source === s && { color: colors.onStrong }]}>{s}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Field label="Deal value" prefix={currency} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="0" testID="lead-value" />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="What they want, when to follow up" multiline style={{ fontSize: 16, fontWeight: '400' }} />

      {cur ? (
        <>
          <MoneyList title="Payments" icon="cash-outline" entries={cur.payments} money={money} />
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Record a payment" prefix={currency} value={payment} onChangeText={setPayment} keyboardType="decimal-pad" placeholder="0" />
            </View>
            <Button title="Add" style={{ paddingHorizontal: 22 }} disabled={parseCents(payment) <= 0} onPress={() => addEntry('payments', payment, () => setPayment(''))} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Record a refund" prefix={currency} value={refund} onChangeText={setRefund} keyboardType="decimal-pad" placeholder="Money you gave back" testID="lead-refund" />
            </View>
            <Button
              testID="lead-refund-save"
              title="Refund"
              variant="ghost"
              style={{ paddingHorizontal: 18 }}
              disabled={parseCents(refund) <= 0}
              onPress={() => addEntry('payments', refund, () => setRefund(''), true)}
            />
          </View>
          <MoneyList title="Delivery costs" icon="construct-outline" entries={cur.costs} money={money} />
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Add a delivery cost" prefix={currency} value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="Supplies, travel" />
            </View>
            <Button title="Add" style={{ paddingHorizontal: 22 }} disabled={parseCents(cost) <= 0} onPress={() => addEntry('costs', cost, () => setCost(''))} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {cur.stage !== 'lost' ? (
              <Button
                title="Mark as lost"
                variant="ghost"
                style={{ flex: 1 }}
                onPress={() => {
                  change((c) => moveCustomer(c, 'lost'));
                  closeRoute();
                }}
              />
            ) : null}
            <Button
              title="Delete"
              variant="danger"
              style={{ flex: 1 }}
              testID="lead-delete"
              onPress={() => setConfirmDelete(true)}
            />
          </View>
        </>
      ) : null}
      {cur ? (
        <Confirm
          visible={confirmDelete}
          title={`Delete ${cur.name}?`}
          message={
            lifetimeValue(cur) !== 0
              ? `This also removes ${money(lifetimeValue(cur))} of revenue from your records and from any make goal. Marking them as lost keeps the history.`
              : 'This removes them and their notes for good.'
          }
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            updateBusiness((x) => ({ ...x, customers: x.customers.filter((c) => c.id !== cur.id) }));
            closeRoute();
          }}
        />
      ) : null}
    </RouteSheet>
  );
}

function MoneyList({
  title,
  icon,
  entries,
  money,
}: {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  entries: MoneyEntry[];
  money: (c: number) => string;
}) {
  if (!entries.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Label>{title}</Label>
      <Card style={{ paddingVertical: 4 }}>
        {entries.map((e, i) => (
          <View key={e.id} style={[styles.row, i < entries.length - 1 && styles.border]}>
            <Ionicons name={icon} size={18} color={colors.sub} />
            <Text style={[type.body, { flex: 1 }]}>
              {e.note} · {shortDate(new Date(e.ts))}
            </Text>
            <Text style={styles.amount}>{money(e.amountCents)}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.boxValue}>{value}</Text>
      <Text style={[type.sub, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  track: { flexDirection: 'row', gap: 4 },
  stage: { flex: 1, height: 34, borderRadius: 8, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  stageOn: { backgroundColor: colors.accent },
  stageText: { fontSize: 11, fontWeight: '700', color: colors.sub },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  amount: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  box: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
  boxValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
});
