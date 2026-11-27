import React, { useState } from 'react';
import { Text } from 'react-native';
import { CurrencyPicker, PaySchedulePicker } from '../components/PlanFields';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Field } from '../components/ui';
import { centsToInput, parseCents } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { type } from '../theme';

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

  const save = () => {
    updateSettings({
      incomeCents: parseCents(income),
      savingsCents: parseCents(savings),
      investCents: parseCents(invest),
      shareCents: parseCents(share),
      cushionCents: parseCents(cushion),
      pay,
      currency,
    });
    haptic.success();
    closeRoute();
  };

  return (
    <RouteSheet
      title="Paycheck and payday"
      footer={<Button testID="save-plan" title="Save" onPress={save} disabled={parseCents(income) <= 0} />}
    >
      <Field label="Take-home pay per paycheck" prefix={currency} value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
      <PaySchedulePicker value={pay} onChange={setPay} />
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
