import React, { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field } from '../components/ui';
import { centsToInput, cycleBounds, fmt, paycheckIn, parseCents, shortDate } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

/** Tell the app what actually came in this paycheck, and choose whether pay is steady or varies. */
export function PaycheckScreen() {
  const { state, updateSettings } = useStore();
  const s = state.settings;
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  const now = new Date();
  const { start, end } = cycleBounds(now, s.pay);
  const key = String(start.getTime());
  const p = paycheckIn(s, start);
  const [amount, setAmount] = useState(centsToInput(p.actual));
  const varies = s.incomeKind === 'varies';
  const cents = parseCents(amount);
  const preview = paycheckIn({ ...s, paychecks: { ...(s.paychecks ?? {}), [key]: cents } }, start);

  const save = () => {
    const next = { ...(s.paychecks ?? {}) };
    if (cents === s.incomeCents) delete next[key];
    else next[key] = cents;
    // Keep about two years of different paychecks.
    const keys = Object.keys(next).map(Number).sort((a, z) => z - a).slice(0, 60);
    updateSettings({ paychecks: Object.fromEntries(keys.map((k) => [String(k), next[String(k)]])) });
    haptic.success();
    closeRoute();
  };

  return (
    <RouteSheet title="This paycheck" footer={<Button testID="paycheck-save" title="Save" disabled={cents <= 0} onPress={save} />}>
      <Field
        testID="paycheck-amount"
        label={`What came in, ${shortDate(start)} to ${shortDate(new Date(end.getTime() - 86400000))}`}
        prefix={s.currency}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0"
        autoFocus
      />
      {/* What it changes, only once there is something to explain. */}
      <Text testID="paycheck-effect" style={[type.sub, { fontSize: 13 }]}>
        {cents > 0 && cents !== s.incomeCents
          ? varies
            ? preview.toBuffer
              ? `${money(preview.toBuffer)} above your usual ${money(s.incomeCents)} goes to your buffer.`
              : preview.fromBuffer
                ? `Your buffer covers ${money(preview.fromBuffer)} of the gap${preview.budgeted < s.incomeCents ? `, so this paycheck budgets ${money(preview.budgeted)}` : ''}.`
                : `Your buffer is empty, so this paycheck budgets ${money(preview.budgeted)}.`
            : `Today's number now uses ${money(cents)} instead of ${money(s.incomeCents)}.`
          : `Usually ${money(s.incomeCents)}.`}
      </Text>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>My pay changes</Text>
          <Text style={[type.sub, { fontSize: 13 }]}>Budget on a lean paycheck; extra fills a buffer.</Text>
        </View>
        <Switch
          testID="paycheck-varies"
          value={varies}
          onValueChange={(v) => {
            haptic.select();
            updateSettings({ incomeKind: v ? 'varies' : 'steady' });
          }}
          trackColor={{ true: colors.accent, false: colors.line }}
        />
      </Card>
      {varies ? (
        <Card style={{ gap: 4 }}>
          <Text style={type.label}>Income buffer</Text>
          <Text testID="paycheck-buffer" style={{ fontSize: 26, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] }}>{money(p.bufferAfter)}</Text>
          <Text style={[type.sub, { fontSize: 13 }]}>Aim for one or two paychecks here.</Text>
        </Card>
      ) : null}
    </RouteSheet>
  );
}
