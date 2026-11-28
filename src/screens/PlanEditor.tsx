import { router } from 'expo-router';
import React, { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { OtherIncomeEditor } from '../components/OtherIncomeEditor';
import { CurrencyPicker, PaySchedulePicker } from '../components/PlanFields';
import { closeRoute, RouteSheet, useDirty } from '../components/RouteSheet';
import { Button, Field } from '../components/ui';
import { centsToInput, parseCents } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

export function PlanEditor() {
  const { state, updateSettings } = useStore();
  const { settings } = state;
  const [income, setIncome] = useState(centsToInput(settings.incomeCents));
  const [savings, setSavings] = useState(centsToInput(settings.savingsCents));
  const [invest, setInvest] = useState(centsToInput(settings.investCents));
  const [share, setShare] = useState(centsToInput(settings.shareCents));
  const [cushion, setCushion] = useState(centsToInput(settings.cushionCents));
  const [pay, setPay] = useState(settings.pay);
  const [currency, setCurrency] = useState(settings.currency);
  const [smooth, setSmooth] = useState(settings.smoothBills);

  const save = () => {
    updateSettings({
      incomeCents: parseCents(income),
      savingsCents: parseCents(savings),
      investCents: parseCents(invest),
      shareCents: parseCents(share),
      cushionCents: parseCents(cushion),
      pay,
      currency,
      smoothBills: smooth,
    });
    haptic.success();
    closeRoute();
  };

  const dirty = useDirty([income, savings, invest, share, cushion, pay, currency, smooth]);

  return (
    <RouteSheet
      dirty={dirty}
      title="Paycheck and payday"
      footer={<Button testID="save-plan" title="Save" onPress={save} disabled={parseCents(income) <= 0} />}
    >
      <Field label={settings.incomeKind === 'varies' ? 'Baseline: a paycheck you can count on' : 'Take-home pay per paycheck'} prefix={currency} value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
      <Text testID="plan-paycheck" onPress={() => router.push('/paycheck')} style={[type.sub, { fontSize: 14, fontWeight: '700', color: colors.accent, marginTop: -space.sm }]}>
        {settings.incomeKind === 'varies' ? 'Pay changes · log what came in and see your buffer' : 'Does your pay change from paycheck to paycheck?'}
      </Text>
      <PaySchedulePicker value={pay} onChange={setPay} />
      <OtherIncomeEditor />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>Even out heavy bill paychecks</Text>
          <Text style={[type.sub, { fontSize: 13 }]}>
            When a paycheck cannot cover its bills, the one before holds money back so both get the same daily number.
          </Text>
        </View>
        <Switch testID="smooth-bills" value={smooth} onValueChange={setSmooth} trackColor={{ true: colors.accent, false: colors.line }} />
      </View>
      <Field
        label="Paid to you first, each paycheck"
        prefix={currency}
        value={savings}
        onChangeText={setSavings}
        keyboardType="decimal-pad"
        placeholder="0"
      />
      <Field label="Invested, each paycheck" prefix={currency} value={invest} onChangeText={setInvest} keyboardType="decimal-pad" placeholder="0" />
      <Field label="Set aside to share, each paycheck" prefix={currency} value={share} onChangeText={setShare} keyboardType="decimal-pad" placeholder="0" />
      <Field
        label="Savings you already have"
        prefix={currency}
        value={cushion}
        onChangeText={setCushion}
        keyboardType="decimal-pad"
        placeholder="0"
        testID="cushion"
      />
      <Text style={[type.sub, { marginTop: -8 }]}>Used to show how many days your savings would cover.</Text>
      <CurrencyPicker value={currency} onChange={setCurrency} />
    </RouteSheet>
  );
}
