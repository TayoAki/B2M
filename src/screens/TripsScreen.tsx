import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stepper } from '../components/bits';
import { CalendarPicker } from '../components/CalendarPicker';
import { ExpenseRow } from '../components/ExpenseRow';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Confirm, Field, Label } from '../components/ui';
import { centsToInput, fmt, parseCents, shortDate, startOfDay, Trip, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { tripEnd, tripSummary } from '../lib/trips';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function TripsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state, updateTrips, updateExpense } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const trips = [...(state.trips ?? [])].sort((a, z) => a.start - z.start);
  const [open, setOpen] = useState<string | null>(id ?? trips.find((t) => tripSummary(state, t).status !== 'past')?.id ?? null);
  const [form, setForm] = useState<{ id?: string; name: string; start: Date | null; days: number; budget: string } | null>(trips.length ? null : { name: '', start: null, days: 5, budget: '' });
  const [confirm, setConfirm] = useState<Trip | null>(null);

  const startEdit = (t?: Trip) => {
    haptic.select();
    setForm(t ? { id: t.id, name: t.name, start: new Date(t.start), days: Math.round((t.end - t.start) / 86400000) + 1, budget: centsToInput(t.budgetCents) } : { name: '', start: null, days: 5, budget: '' });
  };
  const valid = !!form && form.name.trim().length > 0 && !!form.start && parseCents(form.budget) > 0;
  const save = () => {
    if (!form || !form.start) return;
    const now = new Date().getTime();
    const existing = trips.find((t) => t.id === form.id);
    const t: Trip = {
      id: form.id ?? uid(),
      name: form.name.trim(),
      start: startOfDay(form.start).getTime(),
      end: tripEnd(form.start, form.days).getTime(),
      budgetCents: parseCents(form.budget),
      createdAt: existing?.createdAt ?? now,
    };
    updateTrips((list) => (existing ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t]));
    haptic.success();
    setForm(null);
    setOpen(t.id);
  };

  // A preview of what the trip asks of each paycheck, before it is saved.
  const preview = form && valid ? tripSummary(state, { id: 'preview', name: form.name, start: startOfDay(form.start!).getTime(), end: tripEnd(form.start!, form.days).getTime(), budgetCents: parseCents(form.budget), createdAt: new Date().getTime() }) : null;

  return (
    <RouteSheet title="Trips" footer={form ? <Button testID="trip-save" title={form.id ? 'Save trip' : 'Plan this trip'} disabled={!valid} onPress={save} /> : <Button testID="trip-add" title="Plan a trip" onPress={() => startEdit()} />}>
      {!trips.length ? (
        <MascotSays compact mood="wave" message="Plan the trip now and save for it a little each paycheck. While you are away, trip spending comes from its own budget, not your daily number." />
      ) : null}

      {form ? (
        <Card style={{ gap: space.md }}>
          <Field testID="trip-name" label="Where to?" value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} placeholder="Lisbon" maxLength={30} autoFocus={!form.id} />
          <View style={{ gap: space.xs }}>
            <Label>First day</Label>
            <View style={styles.cal}>
              <CalendarPicker testPrefix="trip-cal" selected={form.start} minDate={form.id ? undefined : startOfDay(new Date())} onSelect={(d) => setForm({ ...form, start: d })} />
            </View>
          </View>
          <Stepper
            testID="trip-days"
            label="How many days"
            value={`${form.days} ${form.days === 1 ? 'day' : 'days'}`}
            sub={form.start ? `${shortDate(form.start)} to ${shortDate(tripEnd(form.start, form.days))}` : undefined}
            minusDisabled={form.days <= 1}
            onMinus={() => setForm({ ...form, days: Math.max(1, form.days - 1) })}
            onPlus={() => setForm({ ...form, days: Math.min(90, form.days + 1) })}
          />
          <Field testID="trip-budget" label="Budget for the trip" prefix={currency} value={form.budget} onChangeText={(t) => setForm({ ...form, budget: t })} keyboardType="decimal-pad" placeholder="1500" />
          <Text style={[type.sub, { fontSize: 13 }]}>Spending there: food, getting around, things to do. Flights or hotels you already paid count too, if you log them as trip spending.</Text>
          {preview ? (
            <Text testID="trip-preview" style={[type.sub, { fontSize: 14, color: colors.accent, fontWeight: '700' }]}>
              {preview.perPaycheck > 0 && preview.paychecksLeft > 0
                ? `Leftover sets aside about ${money(preview.perPaycheck)} from this paycheck and ${preview.paychecksLeft} more before you go. That is ${money(preview.allowanceToday)} a day while you are there.`
                : `It comes out of this paycheck, since you go before the next payday. That is ${money(preview.allowanceToday)} a day while you are there.`}
            </Text>
          ) : null}
          {trips.length ? <Button title="Cancel" variant="ghost" onPress={() => setForm(null)} /> : null}
        </Card>
      ) : null}

      {trips.map((t) => {
        const s = tripSummary(state, t);
        const expanded = open === t.id;
        const list = state.expenses.filter((e) => e.tripId === t.id).sort((a, z) => z.ts - a.ts);
        return (
          <Card key={t.id} style={{ gap: space.sm }}>
            <Pressable testID={`trip-${t.name}`} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : t.id)} style={styles.head}>
              <View style={[styles.badge, s.status === 'active' && { backgroundColor: colors.lime }]}>
                <Ionicons name="airplane" size={20} color={s.status === 'active' ? colors.onLime : colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '800' }]}>{t.name}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>
                  {shortDate(new Date(t.start))} to {shortDate(new Date(t.end))} ·{' '}
                  {s.status === 'active' ? `day ${s.dayNumber} of ${s.days}` : s.status === 'upcoming' ? `in ${s.daysUntil} ${s.daysUntil === 1 ? 'day' : 'days'}` : 'done'}
                </Text>
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
            </Pressable>

            {s.status === 'upcoming' ? (
              <View style={{ gap: 6 }}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.max(2, (s.saved / t.budgetCents) * 100)}%` }]} />
                </View>
                <Text testID={`trip-saved-${t.name}`} style={[type.sub, { fontSize: 13 }]}>
                  {money(s.saved)} of {money(t.budgetCents)} saved{s.perPaycheck > 0 ? ` · ${money(s.perPaycheck)} this paycheck` : ''}
                </Text>
              </View>
            ) : (
              <View style={styles.stats}>
                <Stat label={s.status === 'active' ? 'Left for today' : 'Spent'} value={money(s.status === 'active' ? Math.max(0, s.leftToday) : s.spent)} tone={s.status === 'active' && s.leftToday < 0 ? colors.coral : colors.ink} />
                <Stat label="Left of the budget" value={money(Math.max(0, s.left))} />
                <Stat label={s.over ? 'Over, from your paycheck' : 'Budget'} value={money(s.over || t.budgetCents)} tone={s.over ? colors.coral : colors.ink} />
              </View>
            )}
            {s.status === 'past' && !s.over && s.left > 0 ? (
              <Text style={[type.sub, { fontSize: 13, color: colors.accent, fontWeight: '700' }]}>Came in {money(s.left)} under budget.</Text>
            ) : null}

            {expanded ? (
              <View style={{ gap: space.sm }}>
                {list.length ? (
                  <View>
                    {list.map((e, i) => (
                      <ExpenseRow key={e.id} expense={e} currency={currency} onPress={() => router.push({ pathname: '/expense', params: { id: e.id } })} last={i === list.length - 1} />
                    ))}
                  </View>
                ) : (
                  <Text style={[type.sub, { fontSize: 13 }]}>
                    {s.status === 'upcoming' ? 'While you are away, anything you add goes to this trip.' : 'Nothing logged for this trip.'}
                  </Text>
                )}
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button testID={`trip-edit-${t.name}`} title="Edit" variant="ghost" style={styles.btn} onPress={() => startEdit(t)} />
                  <Button testID={`trip-delete-${t.name}`} title="Remove" variant="ghost" style={styles.btn} onPress={() => setConfirm(t)} />
                </View>
              </View>
            ) : null}
          </Card>
        );
      })}

      <Confirm
        visible={!!confirm}
        title={`Remove ${confirm?.name ?? ''}?`}
        message="Saving for it stops. Spending you logged for it stays in your history and counts as everyday spending."
        confirmLabel="Remove"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const t = confirm!;
          updateTrips((l) => l.filter((x) => x.id !== t.id));
          // Its spending stays, as everyday spending.
          for (const e of state.expenses.filter((x) => x.tripId === t.id)) updateExpense({ ...e, tripId: undefined });
          setConfirm(null);
        }}
      />
    </RouteSheet>
  );
}

function Stat({ label, value, tone = colors.ink }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.statValue, { color: tone }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={[type.sub, { fontSize: 12 }]} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cal: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.lg, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  badge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.iceSoft, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.ice },
  stats: { flexDirection: 'row', gap: space.sm },
  statValue: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  btn: { flex: 1, height: 44 },
});
