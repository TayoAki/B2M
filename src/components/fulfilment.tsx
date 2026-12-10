// "How you'll get it": pick up at a Nyoni store, or ship to me (state and ZIP, for the
// shipping fee and sales tax). The full address is taken at checkout.
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { STATES, type Fulfilment, type Quote } from '../lib/charges';
import { money } from '../lib/pricing';
import { c, radius, space } from '../theme';
import { Small } from './ui';

export function FulfilmentPicker({ value, onChange, stores }: { value: Fulfilment | null | undefined; onChange: (f: Fulfilment) => void; stores: string[] }) {
  const ship = value?.type === 'ship' ? value : null;
  const choices: { key: string; label: string; on: boolean; pick: () => void }[] = [
    ...stores.map((name) => ({
      key: `p-${name}`,
      label: `Pick up · ${name.replace(/ [A-Z]{2}$/, '')}`,
      on: value?.type === 'pickup' && value.store === name,
      pick: () => onChange({ type: 'pickup', store: name }),
    })),
    { key: 'ship', label: 'Ship to me', on: !!ship, pick: () => onChange({ type: 'ship', state: ship?.state ?? '', zip: ship?.zip ?? '' }) },
  ];
  return (
    <View>
      <View style={s.row} accessibilityRole="radiogroup">
        {choices.map((ch) => (
          <Pressable key={ch.key} accessibilityRole="radio" accessibilityState={{ selected: ch.on }} onPress={ch.pick} style={[s.chip, ch.on && s.chipOn]}>
            <Text style={[s.chipText, ch.on && s.chipTextOn]}>{ch.label}</Text>
          </Pressable>
        ))}
      </View>
      {ship ? <ShipToFields value={ship} onChange={(v) => onChange({ type: 'ship', ...v })} /> : null}
    </View>
  );
}

/** State and ZIP for shipping: they set the shipping fee and the sales tax. */
export function ShipToFields({ value, onChange }: { value: { state: string; zip?: string }; onChange: (v: { state: string; zip: string }) => void }) {
  const bad = value.state.length === 2 && !STATES.includes(value.state);
  return (
    <View>
      <View style={[s.row, { marginTop: space.sm }]}>
        <TextInput
          accessibilityLabel="State, two letters"
          placeholder="State (GA)"
          placeholderTextColor={c.muted}
          value={value.state}
          onChangeText={(t) => onChange({ state: t.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase(), zip: value.zip ?? '' })}
          autoCapitalize="characters"
          maxLength={2}
          style={[s.input, { flex: 1 }]}
        />
        <TextInput
          accessibilityLabel="ZIP code"
          placeholder="ZIP"
          placeholderTextColor={c.muted}
          value={value.zip ?? ''}
          onChangeText={(t) => onChange({ state: value.state, zip: t.replace(/[^0-9-]/g, '').slice(0, 10) })}
          keyboardType="number-pad"
          inputMode="numeric"
          style={[s.input, { flex: 1.3 }]}
        />
      </View>
      {bad ? <Small style={{ color: c.warn, marginTop: 4 }}>That isn’t a US state code. We ship within the US.</Small> : null}
    </View>
  );
}

/** Items, shipping or pickup, sales tax and the total, as Square will charge them. */
export function QuoteLines({ quote, itemsLabel = 'Items' }: { quote: Quote; itemsLabel?: string }) {
  const row = (label: string, value: string, strong = false) => (
    <View key={label} style={s.qRow}>
      <Text style={[s.qLabel, strong && s.qStrong]}>{label}</Text>
      <Text style={[s.qValue, strong && s.qStrong]}>{value}</Text>
    </View>
  );
  return (
    <View style={{ marginTop: space.sm }}>
      {row(itemsLabel, money(quote.subtotal))}
      {quote.problem ? (
        <Small style={{ marginTop: 4 }}>{quote.problem}</Small>
      ) : (
        <>
          {row(quote.shippingLabel, quote.shipping ? money(quote.shipping) : 'Free')}
          {row(quote.taxLabel, money(quote.tax))}
          {row('Total', money(quote.total), true)}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  qRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  qLabel: { color: c.body, fontSize: 14, flex: 1, paddingRight: space.sm },
  qValue: { color: c.ink, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  qStrong: { color: c.ink, fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, justifyContent: 'center', backgroundColor: c.card },
  chipOn: { backgroundColor: c.gold, borderColor: c.gold },
  chipText: { color: c.body, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: c.night },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, color: c.ink, paddingHorizontal: 14, fontSize: 16, minWidth: 0 },
});
