import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GoldButton, lux, LuxDots, LuxField as Field, LuxLabel, LuxLink, LuxScreen, LuxSegmented, LuxText, LuxTitle } from '../components/lux';
import { cmToIn, inToCm, kgToLb, lbToKg } from '../lib/sizing';
import { useStore } from '../lib/store';
import type { Fit } from '../lib/types';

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
  const [usual, setUsual] = useState<number | null>(profile.usualJacket ?? null);

  const heightCm = units === 'imperial' ? inToCm(Number(ft) * 12 + Number(inch || 0)) : Number(cm);
  const weightKg = units === 'imperial' ? lbToKg(Number(lb)) : Number(kg);
  const valid = heightCm >= 140 && heightCm <= 215 && weightKg >= 40 && weightKg <= 200;

  const next = () => {
    setBasics({ heightCm: Math.round(heightCm * 10) / 10, weightKg: Math.round(weightKg * 10) / 10, fit, usualJacket: usual });
    if (edit) router.back();
    else router.push('/scan/prep');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: lux.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LuxScreen
        onClose={edit ? undefined : () => router.replace('/')}
        footer={
          <>
            <GoldButton label={edit ? 'Save' : 'Continue'} onPress={next} disabled={!valid} />
            <LuxLink label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          </>
        }>
        {!edit ? <Text style={s.step}>Step 1 of 3: Basics</Text> : null}
        <LuxTitle>A few basics</LuxTitle>
        <LuxText>Your height gives the photos a scale. Enter it as accurately as you can.</LuxText>

        <View style={{ marginTop: 22 }}>
          <LuxSegmented
            value={units}
            onChange={setUnits}
            options={[
              { value: 'imperial', label: 'ft / lb' },
              { value: 'metric', label: 'cm / kg' },
            ]}
          />
        </View>

        <LuxLabel>Height</LuxLabel>
        {units === 'imperial' ? (
          <View style={s.row}>
            <Field label="Height feet" value={ft} onChange={setFt} unit="ft" />
            <Field label="Height inches" value={inch} onChange={setInch} unit="in" />
          </View>
        ) : (
          <Field label="Height centimetres" value={cm} onChange={setCm} unit="cm" />
        )}

        <LuxLabel>Weight</LuxLabel>
        {units === 'imperial' ? (
          <Field label="Weight pounds" value={lb} onChange={setLb} unit="lb" />
        ) : (
          <Field label="Weight kilograms" value={kg} onChange={setKg} unit="kg" />
        )}

        <LuxLabel>How do you like a suit to fit?</LuxLabel>
        <LuxSegmented
          value={fit}
          onChange={setFit}
          options={[
            { value: 'slim', label: 'Slim' },
            { value: 'regular', label: 'Regular' },
            { value: 'relaxed', label: 'Relaxed' },
          ]}
        />
        <LuxText style={{ fontSize: 13 }}>{FIT_HELP[fit]}</LuxText>

        <LuxLabel>What jacket size do you usually wear?</LuxLabel>
        <View style={s.sizes} accessibilityRole="radiogroup">
          {[null, ...JACKETS].map((j) => {
            const on = usual === j;
            return (
              <Pressable key={j ?? 'none'} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setUsual(j)} style={[s.size, on && s.sizeOn]}>
                <Text style={[s.sizeText, on && s.sizeTextOn]}>{j ?? 'Not sure'}</Text>
              </Pressable>
            );
          })}
        </View>
        <LuxText style={{ fontSize: 13 }}>Optional. The number on a suit jacket that fits you well (40 in 40R). It helps the scan pick between two sizes.</LuxText>
        {!valid && (
          <LuxText style={{ color: lux.warn, fontSize: 13 }}>
            {'Enter a height between 4\'7" and 7\'0" (140–215 cm) and a weight between 88 and 440 lb (40–200 kg).'}
          </LuxText>
        )}
        {!edit ? <LuxDots index={1} count={4} /> : null}
      </LuxScreen>
    </KeyboardAvoidingView>
  );
}

const JACKETS = [36, 38, 40, 42, 44, 46, 48, 50, 52, 54];

const s = StyleSheet.create({
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  size: { minWidth: 52, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: lux.line, backgroundColor: lux.field, alignItems: 'center', justifyContent: 'center' },
  sizeOn: { backgroundColor: lux.ink, borderColor: lux.gold },
  sizeText: { color: lux.muted, fontSize: 15, fontWeight: '600' },
  sizeTextOn: { color: lux.text },
  step: { color: lux.gold, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 },
  row: { flexDirection: 'row', gap: 10 },
});
