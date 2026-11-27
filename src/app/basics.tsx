import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Display, H2, Screen, Segmented, Small } from '../components/ui';
import { cmToIn, inToCm, kgToLb, lbToKg } from '../lib/sizing';
import { useStore } from '../lib/store';
import type { Fit } from '../lib/types';
import { c, radius, space } from '../theme';

function Field({
  value,
  onChange,
  unit,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  unit: string;
  label: string;
}) {
  return (
    <View style={s.field}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, '').slice(0, 5))}
        keyboardType="decimal-pad"
        inputMode="decimal"
        returnKeyType="done"
        selectTextOnFocus
        style={s.input}
      />
      <Text style={s.unit}>{unit}</Text>
    </View>
  );
}

const FIT_HELP: Record<Fit, string> = {
  slim: 'Close to the body. Between two sizes, we pick the smaller.',
  regular: 'Room to move without extra cloth. The usual choice.',
  relaxed: 'Easier through chest and waist. Between two sizes, we pick the larger.',
};

export default function Basics() {
  const { profile, units, setUnits, setBasics } = useStore();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const totalIn = Math.round(cmToIn(profile.heightCm));
  const [ft, setFt] = useState(String(Math.floor(totalIn / 12)));
  const [inch, setInch] = useState(String(totalIn % 12));
  const [cm, setCm] = useState(String(Math.round(profile.heightCm)));
  const [lb, setLb] = useState(String(Math.round(kgToLb(profile.weightKg))));
  const [kg, setKg] = useState(String(Math.round(profile.weightKg)));
  const [fit, setFit] = useState<Fit>(profile.fit);

  const heightCm = units === 'imperial' ? inToCm(Number(ft) * 12 + Number(inch || 0)) : Number(cm);
  const weightKg = units === 'imperial' ? lbToKg(Number(lb)) : Number(kg);
  const valid = heightCm >= 140 && heightCm <= 215 && weightKg >= 40 && weightKg <= 200;

  const next = () => {
    setBasics({ heightCm: Math.round(heightCm * 10) / 10, weightKg: Math.round(weightKg * 10) / 10, fit });
    if (edit) router.back();
    else router.push('/scan/prep');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        back
        step={edit ? undefined : 'Step 1 of 3'}
        footer={<Button label={edit ? 'Save' : 'Continue'} onPress={next} disabled={!valid} />}>
        <Display>A few basics</Display>
        <Body style={{ marginTop: space.sm }}>
          Your height gives the photos a scale. Enter it as accurately as you can.
        </Body>

        <View style={{ marginTop: space.lg }}>
          <Segmented
            value={units}
            onChange={setUnits}
            options={[
              { value: 'imperial', label: 'ft / lb' },
              { value: 'metric', label: 'cm / kg' },
            ]}
          />
        </View>

        <H2 style={s.label}>Height</H2>
        {units === 'imperial' ? (
          <View style={s.row}>
            <Field label="Height feet" value={ft} onChange={setFt} unit="ft" />
            <Field label="Height inches" value={inch} onChange={setInch} unit="in" />
          </View>
        ) : (
          <Field label="Height centimetres" value={cm} onChange={setCm} unit="cm" />
        )}

        <H2 style={s.label}>Weight</H2>
        {units === 'imperial' ? (
          <Field label="Weight pounds" value={lb} onChange={setLb} unit="lb" />
        ) : (
          <Field label="Weight kilograms" value={kg} onChange={setKg} unit="kg" />
        )}

        <H2 style={s.label}>How do you like a suit to fit?</H2>
        <Segmented
          value={fit}
          onChange={setFit}
          options={[
            { value: 'slim', label: 'Slim' },
            { value: 'regular', label: 'Regular' },
            { value: 'relaxed', label: 'Relaxed' },
          ]}
        />
        <Small style={{ marginTop: space.sm }}>{FIT_HELP[fit]}</Small>
        {!valid && (
          <Small style={{ marginTop: space.md, color: c.warn }}>
            {'Enter a height between 4\'7" and 7\'0" (140–215 cm) and a weight between 88 and 440 lb (40–200 kg).'}
          </Small>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  label: { marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: space.md,
    minHeight: 56,
  },
  input: { flex: 1, fontSize: 22, color: c.ink, paddingVertical: 10, minWidth: 0 },
  unit: { fontSize: 15, color: c.muted, marginLeft: 8 },
});
