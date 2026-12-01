import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Card, Display, H2, Screen, Small } from '../components/ui';
import { sendTailorCheck } from '../lib/api';
import { fmtLen, inToCm } from '../lib/sizing';
import { useStore } from '../lib/store';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS, type Measurements } from '../lib/types';
import { c, radius, space } from '../theme';

const DAY = 24 * 60 * 60 * 1000;
type Key = keyof Measurements;

/**
 * For Nyoni tailors: tape-measure the customer right after their scan and log both,
 * so the scan can be calibrated and its real accuracy measured.
 */
export default function TailorCheck() {
  const { profile, units, tailorCode, setTailorCode } = useStore();
  const scan = profile.lastScan;
  // Read the clock once when the screen opens, not on every render.
  const [openedAt] = useState(() => Date.now());
  const fresh = !!scan && openedAt - scan.at < DAY;
  const unit = units === 'imperial' ? 'in' : 'cm';
  const [code, setCode] = useState(tailorCode);
  const [tape, setTape] = useState<Partial<Record<Key, string>>>({});
  const [jacket, setJacket] = useState('');
  const [trouser, setTrouser] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'saved' | 'wrong_code' | 'failed'>('idle');

  if (!scan || !fresh) {
    return (
      <Screen back footer={<Button label="Start a scan" onPress={() => router.push('/scan/prep')} />}>
        <Display>Tailor check</Display>
        <Body style={{ marginTop: space.sm }}>
          Do a photo scan with the customer first, then come straight back here to enter your tape
          measurements. A tailor check compares the two so the scan can be tuned.
        </Body>
      </Screen>
    );
  }

  const toCm = (v: string) => {
    const n = Number(v);
    if (!v || !Number.isFinite(n) || n <= 0) return null;
    return units === 'imperial' ? inToCm(n) : n;
  };
  const taped = Object.fromEntries(
    MEASUREMENT_KEYS.map((k) => [k, toCm(tape[k] ?? '')]).filter(([, v]) => v != null),
  ) as Partial<Measurements>;
  const count = Object.keys(taped).length;
  const jacketOk = !jacket || /^\d{2}(S|R|L|XL)$/i.test(jacket.trim());
  const trouserOk = !trouser || (/^\d{2}$/.test(trouser.trim()) && Number(trouser) >= 24 && Number(trouser) <= 60);
  const ready = count >= 3 && consent && code.trim().length > 0 && jacketOk && trouserOk;

  const submit = async () => {
    setState('sending');
    const result = await sendTailorCheck(code.trim(), {
      tape: Object.fromEntries(Object.entries(taped).map(([k, v]) => [k, Math.round((v as number) * 10) / 10])),
      bestJacket: jacket.trim().toUpperCase() || undefined,
      bestTrouserWaist: trouser ? Number(trouser) : undefined,
      consent: true,
      heightCm: scan.heightCm,
      weightKg: scan.weightKg,
      fit: scan.fit,
      method: scan.method,
      shown: scan.shown,
      raw: scan.raw,
    });
    if (result === 'saved') setTailorCode(code.trim());
    setState(result);
  };

  if (state === 'saved') {
    return (
      <Screen footer={<Button label="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'))} />}>
        <Display>Saved. Thank you.</Display>
        <Body style={{ marginTop: space.sm }}>How this scan compared with your tape:</Body>
        <Card style={{ marginTop: space.md, paddingVertical: 4 }}>
          <View style={[s.row, s.head]}>
            <Text style={[s.cell, s.label]} />
            <Text style={s.cellHead}>Scan</Text>
            <Text style={s.cellHead}>Tape</Text>
            <Text style={s.cellHead}>Off by</Text>
          </View>
          {MEASUREMENT_KEYS.filter((k) => taped[k] != null).map((k) => {
            const diff = scan.shown[k] - (taped[k] as number);
            const close = Math.abs(diff) <= 2.5;
            const shownDiff = fmtLen(Math.abs(diff), units);
            const sign = shownDiff === '0"' || shownDiff === '0 cm' ? '' : diff > 0 ? '+' : '−';
            return (
              <View key={k} style={[s.row, s.line]}>
                <Text style={[s.cell, s.label]}>{MEASUREMENT_LABELS[k]}</Text>
                <Text style={s.cell}>{fmtLen(scan.shown[k], units)}</Text>
                <Text style={s.cell}>{fmtLen(taped[k] as number, units)}</Text>
                <Text style={[s.cell, { color: close ? c.good : c.warn, fontWeight: '700' }]}>
                  {sign}
                  {shownDiff}
                </Text>
              </View>
            );
          })}
        </Card>
        <Small style={{ marginTop: space.sm }}>Green is within 1 inch (2.5 cm).</Small>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        back
        footer={
          <>
            {state === 'wrong_code' && <Small style={{ color: c.warn, textAlign: 'center' }}>That tailor code is not right.</Small>}
            {state === 'failed' && <Small style={{ color: c.warn, textAlign: 'center' }}>Not saved. Check the connection and try again.</Small>}
            <Button label={state === 'sending' ? 'Saving…' : 'Save tailor check'} onPress={submit} disabled={!ready || state === 'sending'} />
          </>
        }>
        <Display>Tailor check</Display>
        <Body style={{ marginTop: space.sm }}>
          Tape-measure the customer now, in the clothes they scanned in, and enter what you find.
          At least three measurements; leave the rest blank. The scan&apos;s numbers stay hidden
          until you save, so they can&apos;t sway your tape.
        </Body>

        <H2 style={s.section}>Tailor code</H2>
        <TextInput
          accessibilityLabel="Tailor code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          placeholder="Code from your manager"
          placeholderTextColor={c.muted}
          style={s.text}
        />

        <H2 style={s.section}>Tape measurements ({unit})</H2>
        <Card style={{ paddingVertical: 4 }}>
          {MEASUREMENT_KEYS.map((k, i) => (
            <View key={k} style={[s.row, i > 0 && s.line]}>
              <View style={{ flex: 1 }}>
                <Text style={s.rowLabel}>{MEASUREMENT_LABELS[k]}</Text>
              </View>
              <TextInput
                accessibilityLabel={`${MEASUREMENT_LABELS[k]} by tape in ${unit}`}
                value={tape[k] ?? ''}
                onChangeText={(t) => setTape((v) => ({ ...v, [k]: t.replace(/[^0-9.]/g, '').slice(0, 5) }))}
                keyboardType="decimal-pad"
                inputMode="decimal"
                style={s.input}
              />
            </View>
          ))}
        </Card>

        <H2 style={s.section}>Sizes that fit best (optional)</H2>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Small style={{ marginBottom: 4 }}>Jacket, e.g. 40R</Small>
            <TextInput
              accessibilityLabel="Best-fitting jacket size"
              value={jacket}
              onChangeText={(t) => setJacket(t.toUpperCase().slice(0, 4))}
              autoCapitalize="characters"
              style={[s.text, !jacketOk && { borderColor: c.warn }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Small style={{ marginBottom: 4 }}>Trouser waist, e.g. 34</Small>
            <TextInput
              accessibilityLabel="Best-fitting trouser waist"
              value={trouser}
              onChangeText={(t) => setTrouser(t.replace(/[^0-9]/g, '').slice(0, 2))}
              keyboardType="number-pad"
              inputMode="numeric"
              style={[s.text, !trouserOk && { borderColor: c.warn }]}
            />
          </View>
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consent }}
          onPress={() => setConsent((v) => !v)}
          style={s.check}>
          <View style={[s.box, consent && s.boxOn]}>{consent ? <Text style={s.tick}>✓</Text> : null}</View>
          <Text style={s.checkLabel}>
            The customer agrees to share these measurements, with their height, weight and fit
            preference, to improve the scan. No photos or names are sent.
          </Text>
        </Pressable>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  section: { marginTop: space.lg, marginBottom: space.sm },
  text: {
    backgroundColor: c.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: space.md,
    minHeight: 50,
    fontSize: 16,
    color: c.ink,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  head: { paddingVertical: 8 },
  rowLabel: { fontSize: 16, fontWeight: '600', color: c.ink },
  input: {
    width: 96,
    backgroundColor: c.paper,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 12,
    minHeight: 46,
    fontSize: 18,
    color: c.ink,
    textAlign: 'right',
  },
  cell: { flex: 1, fontSize: 14, color: c.ink, textAlign: 'right', fontVariant: ['tabular-nums'] },
  cellHead: { flex: 1, fontSize: 12, color: c.muted, textAlign: 'right', fontWeight: '600' },
  label: { flex: 1.4, textAlign: 'left', color: c.body },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: space.lg, minHeight: 44 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: c.gold },
  tick: { color: c.night, fontSize: 15, fontWeight: '700', lineHeight: 18 },
  checkLabel: { flex: 1, fontSize: 15, lineHeight: 21, color: c.ink },
});
