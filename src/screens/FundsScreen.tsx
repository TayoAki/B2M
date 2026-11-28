import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarPicker } from '../components/CalendarPicker';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Confirm, Field, Label } from '../components/ui';
import {
  centsToInput,
  computeBudget,
  cycleBounds,
  everyOf,
  fmt,
  Fund,
  fundBalance,
  fundShare,
  nextDue,
  paychecksPerMonth,
  parseCents,
  shortDate,
  startOfDay,
  uid,
} from '../lib/budget';
import { haptic } from '../lib/haptics';
import { tripSummary } from '../lib/trips';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const ICONS: IconName[] = ['gift', 'car', 'medkit', 'paw', 'school', 'phone-portrait', 'home', 'airplane', 'shirt', 'build', 'heart', 'sparkles'];
const IDEAS: { name: string; icon: IconName; mode: Fund['mode']; amount: number }[] = [
  { name: 'Christmas and gifts', icon: 'gift', mode: 'date', amount: 600 },
  { name: 'Car repairs', icon: 'car', mode: 'steady', amount: 25 },
  { name: 'Medical', icon: 'medkit', mode: 'steady', amount: 20 },
  { name: 'Pet', icon: 'paw', mode: 'steady', amount: 15 },
  { name: 'Back to school', icon: 'school', mode: 'date', amount: 300 },
  { name: 'New phone', icon: 'phone-portrait', mode: 'date', amount: 800 },
];

type Draft = { id?: string; name: string; icon: IconName; mode: Fund['mode']; target: string; due: Date | null; per: string; cap: string };

export function FundsScreen() {
  const { state, updateFunds } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const now = new Date();
  const b = computeBudget(state, now);
  const funds = state.funds.filter((f) => !f.closedAt);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [move, setMove] = useState('');
  const [closing, setClosing] = useState<Fund | null>(null);
  const held = funds.reduce((t, f) => t + Math.max(0, fundBalance(state, f, now).balance), 0);
  const yearly = state.bills.filter((x) => everyOf(x) > 1);
  const trips = state.trips.filter((t) => t.end >= startOfDay(now).getTime());

  const start = (idea?: (typeof IDEAS)[number], f?: Fund) => {
    haptic.select();
    if (f) {
      setDraft({ id: f.id, name: f.name, icon: f.icon as IconName, mode: f.mode, target: f.mode === 'date' ? centsToInput(f.targetCents) : '', due: f.dueDate ? new Date(f.dueDate) : null, per: centsToInput(f.perPaycheckCents), cap: f.mode === 'steady' && f.targetCents ? centsToInput(f.targetCents) : '' });
      return;
    }
    setDraft({ name: idea?.name ?? '', icon: idea?.icon ?? 'sparkles', mode: idea?.mode ?? 'date', target: idea && idea.mode === 'date' ? String(idea.amount) : '', due: idea?.name.startsWith('Christmas') ? new Date(now.getFullYear(), 11, 15) : null, per: idea && idea.mode === 'steady' ? String(idea.amount) : '', cap: '' });
  };
  const toFund = (d: Draft, existing?: Fund): Fund => ({
    id: existing?.id ?? uid(),
    name: d.name.trim(),
    icon: d.icon,
    mode: d.mode,
    targetCents: d.mode === 'date' ? parseCents(d.target) : parseCents(d.cap),
    dueDate: d.mode === 'date' && d.due ? startOfDay(d.due).getTime() : undefined,
    perPaycheckCents: d.mode === 'steady' ? parseCents(d.per) : 0,
    createdAt: existing?.createdAt ?? now.getTime(),
    moves: existing?.moves ?? [],
    paused: existing?.paused,
  });
  const valid = !!draft && !!draft.name.trim() && (draft.mode === 'date' ? parseCents(draft.target) > 0 && !!draft.due && draft.due > now : parseCents(draft.per) > 0);
  const preview = draft && valid ? toFund(draft, state.funds.find((f) => f.id === draft.id)) : null;
  const perCheck = preview ? fundShare(state, preview, cycleBounds(now, state.settings.pay).start) : 0;
  const save = () => {
    if (!draft || !valid) return;
    const existing = state.funds.find((f) => f.id === draft.id);
    const f = toFund(draft, existing);
    updateFunds((l) => (existing ? l.map((x) => (x.id === f.id ? f : x)) : [...l, f]));
    haptic.success();
    setDraft(null);
    setOpen(f.id);
  };
  const addMove = (f: Fund, sign: 1 | -1) => {
    const amt = parseCents(move);
    if (amt <= 0) return;
    updateFunds((l) => l.map((x) => (x.id === f.id ? { ...x, moves: [...x.moves, { id: uid(), amountCents: sign * amt, ts: new Date().getTime(), note: sign > 0 ? 'Added' : 'Taken out' }] } : x)));
    setMove('');
    haptic.success();
  };

  return (
    <RouteSheet
      title="Saving ahead"
      footer={draft ? <Button testID="fund-save" title={draft.id ? 'Save' : 'Start this fund'} disabled={!valid} onPress={save} /> : <Button testID="fund-add" title="Start a fund" onPress={() => start()} />}
    >
      <MascotSays
        compact
        mood="happy"
        message={
          funds.length
            ? `This paycheck sets aside ${money(b.plannedTotal)} so the big things are ready when they come. Spend from a fund and your daily number stays put.`
            : 'Sinking funds turn the big, expected costs into small amounts every paycheck. Christmas stops being a shock.'
        }
      />

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Card style={styles.stat}>
          <Text testID="funds-this-paycheck" style={styles.statValue}>{money(b.plannedTotal)}</Text>
          <Text style={[type.sub, { fontSize: 12 }]}>set aside this paycheck</Text>
        </Card>
        <Card style={styles.stat}>
          <Text testID="funds-held" style={styles.statValue}>{money(held)}</Text>
          <Text style={[type.sub, { fontSize: 12 }]}>held in your funds</Text>
        </Card>
      </View>

      {draft ? (
        <Card style={{ gap: space.md }}>
          <Field testID="fund-name" label="What it is for" value={draft.name} onChangeText={(t) => setDraft({ ...draft, name: t })} placeholder="Car repairs" maxLength={30} autoFocus={!draft.name} />
          <View style={styles.icons}>
            {ICONS.map((ic) => (
              <Pressable key={ic} accessibilityRole="radio" accessibilityLabel={String(ic)} accessibilityState={{ checked: draft.icon === ic }} onPress={() => setDraft({ ...draft, icon: ic })} style={[styles.iconBtn, draft.icon === ic && styles.iconOn]}>
                <Ionicons name={ic} size={20} color={draft.icon === ic ? colors.onStrong : colors.ink} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['date', 'steady'] as const).map((m) => (
              <Pressable key={m} testID={`fund-mode-${m}`} accessibilityRole="radio" accessibilityState={{ checked: draft.mode === m }} onPress={() => { haptic.select(); setDraft({ ...draft, mode: m }); }} style={[styles.mode, draft.mode === m && styles.iconOn]}>
                <Text style={[styles.modeText, draft.mode === m && { color: colors.onStrong }]}>{m === 'date' ? 'Need it by a date' : 'A bit every paycheck'}</Text>
              </Pressable>
            ))}
          </View>
          {draft.mode === 'date' ? (
            <>
              <Field testID="fund-target" label="How much you need" prefix={currency} value={draft.target} onChangeText={(t) => setDraft({ ...draft, target: t })} keyboardType="decimal-pad" placeholder="600" />
              <View style={{ gap: space.xs }}>
                <Label>By when</Label>
                <View style={styles.cal}>
                  <CalendarPicker testPrefix="fund-cal" selected={draft.due} minDate={startOfDay(now)} onSelect={(d) => setDraft({ ...draft, due: d })} />
                </View>
              </View>
            </>
          ) : (
            <>
              <Field testID="fund-per" label="Each paycheck" prefix={currency} value={draft.per} onChangeText={(t) => setDraft({ ...draft, per: t })} keyboardType="decimal-pad" placeholder="25" />
              <Field testID="fund-cap" label="Stop at (optional)" prefix={currency} value={draft.cap} onChangeText={(t) => setDraft({ ...draft, cap: t })} keyboardType="decimal-pad" placeholder="No limit" />
            </>
          )}
          {preview ? (
            <Text testID="fund-preview" style={[type.sub, { color: colors.accent, fontWeight: '700' }]}>
              {preview.mode === 'date'
                ? `About ${money(perCheck)} from this paycheck and each one until ${shortDate(new Date(preview.dueDate!))}.`
                : `${money(preview.perPaycheckCents)} a paycheck, about ${money(Math.round(preview.perPaycheckCents * paychecksPerMonth(state.settings.pay)))} a month${preview.targetCents ? `, until it reaches ${money(preview.targetCents)}` : ''}.`}
            </Text>
          ) : null}
          <Button title="Cancel" variant="ghost" onPress={() => setDraft(null)} />
        </Card>
      ) : null}

      {funds.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Your funds</Label>
          {funds.map((f) => {
            const fb = fundBalance(state, f, now);
            const expanded = open === f.id;
            const goal = f.targetCents || 0;
            const past = f.mode === 'date' && f.dueDate && f.dueDate < startOfDay(now).getTime();
            return (
              <Card key={f.id} style={{ gap: space.sm }}>
                <Pressable testID={`fund-${f.name}`} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => { setOpen(expanded ? null : f.id); setMove(''); }} style={styles.head}>
                  <View style={styles.badge}>
                    <Ionicons name={f.icon as IconName} size={20} color={colors.ink} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '800' }]}>{f.name}</Text>
                    <Text style={[type.sub, { fontSize: 13 }]}>
                      {f.paused
                        ? 'Paused'
                        : f.mode === 'date'
                          ? past
                            ? `Was due ${shortDate(new Date(f.dueDate!))}`
                            : `By ${shortDate(new Date(f.dueDate!))} · ${money(fb.thisPaycheck)} this paycheck`
                          : `${money(f.perPaycheckCents)} every paycheck${fb.thisPaycheck === 0 && goal ? ' · full' : ''}`}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text testID={`fund-balance-${f.name}`} style={[styles.value, fb.balance < 0 && { color: colors.coral }]}>{money(fb.balance)}</Text>
                    {goal ? <Text style={[type.sub, { fontSize: 12 }]}>of {money(goal)}</Text> : null}
                  </View>
                </Pressable>
                {goal ? (
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.max(2, Math.min(100, (fb.balance / goal) * 100))}%` }]} />
                  </View>
                ) : null}
                {expanded ? (
                  <View style={{ gap: space.sm }}>
                    <Text style={[type.sub, { fontSize: 13 }]}>
                      {money(fb.fromPay)} from paychecks{fb.moves ? `, ${fb.moves > 0 ? '+' : '-'}${money(Math.abs(fb.moves))} moved by you` : ''}{fb.spent ? `, ${money(fb.spent)} spent from it` : ''}. Spend from it by choosing it when you add spending.
                    </Text>
                    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
                      <View style={{ flex: 1 }}>
                        <Field testID={`fund-move-${f.name}`} label="Move money" prefix={currency} value={move} onChangeText={setMove} keyboardType="decimal-pad" placeholder="0" />
                      </View>
                      <Button testID={`fund-in-${f.name}`} title="Add" disabled={parseCents(move) <= 0} style={styles.small} onPress={() => addMove(f, 1)} />
                      <Button title="Take out" variant="ghost" disabled={parseCents(move) <= 0} style={styles.small} onPress={() => addMove(f, -1)} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: space.sm }}>
                      {past ? (
                        <Button
                          testID={`fund-again-${f.name}`}
                          title="Again next year"
                          style={styles.btn}
                          onPress={() => {
                            const d = new Date(f.dueDate!);
                            const next: Fund = { ...f, id: uid(), dueDate: new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()).getTime(), createdAt: now.getTime(), moves: fb.balance > 0 ? [{ id: uid(), amountCents: fb.balance, ts: now.getTime(), note: 'Left from last year' }] : [] };
                            updateFunds((l) => [...l.map((x) => (x.id === f.id ? { ...x, closedAt: now.getTime(), moves: fb.balance > 0 ? [...x.moves, { id: uid(), amountCents: -fb.balance, ts: now.getTime(), note: 'Moved to next year' }] : x.moves } : x)), next]);
                            haptic.success();
                          }}
                        />
                      ) : (
                        <Button title={f.paused ? 'Resume' : 'Pause'} variant="ghost" style={styles.btn} onPress={() => updateFunds((l) => l.map((x) => (x.id === f.id ? { ...x, paused: !x.paused } : x)))} />
                      )}
                      <Button testID={`fund-edit-${f.name}`} title="Edit" variant="ghost" style={styles.btn} onPress={() => start(undefined, f)} />
                      <Button testID={`fund-close-${f.name}`} title="Close" variant="ghost" style={styles.btn} onPress={() => setClosing(f)} />
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      ) : null}

      {!draft && funds.length < 4 ? (
        <View style={{ gap: space.sm }}>
          <Label>Ideas</Label>
          <View style={styles.ideas}>
            {IDEAS.filter((i) => !funds.some((f) => f.name === i.name)).map((i) => (
              <Pressable key={i.name} testID={`fund-idea-${i.name}`} accessibilityRole="button" accessibilityLabel={`Start ${i.name}`} onPress={() => start(i)} style={styles.idea}>
                <Ionicons name={i.icon} size={16} color={colors.ink} />
                <Text style={styles.ideaText}>{i.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {yearly.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Bills you save ahead for</Label>
          <Pressable accessibilityRole="button" onPress={() => router.push('/bills')}>
            <Card style={{ paddingVertical: 4 }}>
              {yearly.map((x, i) => {
                const share = b.planned.find((p) => p.id === x.id)?.amountCents ?? 0;
                return (
                  <View key={x.id} style={[styles.row, i < yearly.length - 1 && styles.border]}>
                    <Ionicons name="receipt-outline" size={20} color={colors.ink} />
                    <View style={{ flex: 1 }}>
                      <Text style={[type.body, { fontWeight: '600' }]}>{x.name}</Text>
                      <Text style={[type.sub, { fontSize: 13 }]}>{money(x.amountCents)} due {shortDate(nextDue(x, now))}</Text>
                    </View>
                    <Text style={[type.sub, { fontSize: 13 }]}>{money(share)} this paycheck</Text>
                  </View>
                );
              })}
            </Card>
          </Pressable>
        </View>
      ) : null}

      {trips.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Trips</Label>
          <Pressable accessibilityRole="button" onPress={() => router.push('/trips')}>
            <Card style={{ paddingVertical: 4 }}>
              {trips.map((t, i) => {
                const ts = tripSummary(state, t, now);
                return (
                  <View key={t.id} style={[styles.row, i < trips.length - 1 && styles.border]}>
                    <Ionicons name="airplane-outline" size={20} color={colors.ink} />
                    <View style={{ flex: 1 }}>
                      <Text style={[type.body, { fontWeight: '600' }]}>{t.name}</Text>
                      <Text style={[type.sub, { fontSize: 13 }]}>{money(ts.saved)} of {money(t.budgetCents)} · {shortDate(new Date(t.start))}</Text>
                    </View>
                    <Text style={[type.sub, { fontSize: 13 }]}>{money(ts.perPaycheck)} this paycheck</Text>
                  </View>
                );
              })}
            </Card>
          </Pressable>
        </View>
      ) : null}

      <Confirm
        visible={!!closing}
        title={`Close ${closing?.name ?? ''}?`}
        message="It stops saving from your paychecks. What it set aside so far stays in your history."
        confirmLabel="Close fund"
        onCancel={() => setClosing(null)}
        onConfirm={() => {
          const f = closing!;
          updateFunds((l) => l.map((x) => (x.id === f.id ? { ...x, closedAt: new Date().getTime() } : x)));
          setClosing(null);
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, gap: 2 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  mode: { flex: 1, minHeight: 44, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  modeText: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  cal: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.lg, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  badge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.greenSoft, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 17, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  small: { height: 58, paddingHorizontal: space.md },
  btn: { flex: 1, height: 44, paddingHorizontal: space.sm },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  ideaText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, minHeight: 56 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
