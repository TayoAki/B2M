import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Display, Screen, Small } from '../components/ui';
import { estimateFromBasics } from '../lib/estimate';
import { goHome } from '../lib/nav';
import { cmToIn, inToCm } from '../lib/sizing';
import { useStore } from '../lib/store';
import { MEASUREMENT_HELP, MEASUREMENT_KEYS, MEASUREMENT_LABELS, type Measurements } from '../lib/types';
import { c, radius, space } from '../theme';

const LIMITS_CM: Record<keyof Measurements, [number, number]> = {
  chest: [70, 160],
  waist: [55, 160],
  hips: [70, 160],
  shoulders: [34, 60],
  sleeve: [48, 78],
  neck: [30, 55],
  inseam: [60, 100],
};

export default function EditMeasurements() {
  const { profile, units, onboarded, setMeasurements } = useStore();
  const start = profile.measurements ?? estimateFromBasics(profile.heightCm, profile.weightKg);
  const show = (cm: number) =>
    units === 'imperial' ? String(Math.round(cmToIn(cm) * 2) / 2) : String(Math.round(cm));
  const [vals, setVals] = useState<Record<string, string>>(
    Object.fromEntries(MEASUREMENT_KEYS.map((k) => [k, show(start[k])])),
  );
  // Only fields the person changed are saved from the text box. The others keep their exact
  // stored value: the boxes show rounded numbers, and saving those back would shift sizes.
  const [touched, setTouched] = useState<Partial<Record<keyof Measurements, true>>>({});

  const toCm = (k: keyof Measurements) => {
    const n = Number(vals[k]);
    return units === 'imperial' ? inToCm(n) : n;
  };
  const bad = MEASUREMENT_KEYS.filter((k) => {
    const v = toCm(k);
    return !(v >= LIMITS_CM[k][0] && v <= LIMITS_CM[k][1]);
  });

  const save = () => {
    const m = Object.fromEntries(
      MEASUREMENT_KEYS.map((k) => [k, touched[k] ? Math.round(toCm(k) * 10) / 10 : start[k]]),
    ) as Measurements;
    const wasOnboarded = onboarded;
    setMeasurements(m, 'manual', []);
    if (wasOnboarded && router.canGoBack()) router.back();
    else goHome();
  };

  const unit = units === 'imperial' ? 'in' : 'cm';
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen back footer={<Button label="Save measurements" onPress={save} disabled={bad.length > 0} />}>
        <Display>Your measurements</Display>
        <Body style={{ marginTop: space.sm }}>
          Change any number a tape measure or tailor has given you. Your sizes update to match.
        </Body>
        <View style={{ marginTop: space.lg, gap: space.md }}>
          {MEASUREMENT_KEYS.map((k) => {
            const wrong = bad.includes(k);
            return (
              <View key={k} style={s.item}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>{MEASUREMENT_LABELS[k]}</Text>
                  <Small style={wrong ? { color: c.warn } : undefined}>
                    {wrong
                      ? `Enter ${show(LIMITS_CM[k][0])}–${show(LIMITS_CM[k][1])} ${unit}.`
                      : MEASUREMENT_HELP[k]}
                  </Small>
                </View>
                <View style={[s.field, wrong && { borderColor: c.warn }]}>
                  <TextInput
                    accessibilityLabel={`${MEASUREMENT_LABELS[k]} in ${unit}`}
                    value={vals[k]}
                    onChangeText={(t) => {
                        setTouched((x) => ({ ...x, [k]: true }));
                        setVals((v) => ({ ...v, [k]: t.replace(/[^0-9.]/g, '').slice(0, 5) }));
                      }
                    }
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    selectTextOnFocus
                    style={s.input}
                  />
                  <Text style={s.unit}>{unit}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { fontSize: 16, fontWeight: '600', color: c.ink },
  field: {
    width: 112,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 12,
    minHeight: 50,
  },
  input: { flex: 1, fontSize: 18, color: c.ink, minWidth: 0, paddingVertical: 8 },
  unit: { fontSize: 14, color: c.muted, marginLeft: 4 },
});
