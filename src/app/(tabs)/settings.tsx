import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Display, Eyebrow, H2, Screen, Segmented, Small } from '../../components/ui';
import { config } from '../../lib/config';
import { fmtHeight, fmtWeight } from '../../lib/sizing';
import { useStore } from '../../lib/store';
import { c, space } from '../../theme';

function Row({ label, value, onPress, first }: { label: string; value?: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.row, !first && s.line, pressed && { opacity: 0.6 }]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value ? `${value}  ›` : '›'}</Text>
    </Pressable>
  );
}

export default function Settings() {
  const { units, setUnits, profile, eraseEverything } = useStore();
  const [confirming, setConfirming] = useState(false);

  const erase = async () => {
    await eraseEverything();
    router.replace('/welcome');
  };
  const askErase = () => {
    if (Platform.OS === 'web') return setConfirming(true);
    Alert.alert(
      'Delete all my data?',
      'This removes your measurements, sizes and suit designs from this phone. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete everything', style: 'destructive', onPress: erase },
      ],
    );
  };

  return (
    <Screen>
      <Eyebrow>Settings</Eyebrow>
      <Display style={{ marginTop: space.sm }}>Settings</Display>

      <H2 style={s.head}>Units</H2>
      <Segmented
        value={units}
        onChange={setUnits}
        options={[
          { value: 'imperial', label: 'Inches and pounds' },
          { value: 'metric', label: 'Centimetres and kilos' },
        ]}
      />

      <H2 style={s.head}>About you</H2>
      <Card style={s.card}>
        <Row
          first
          label="Height, weight, fit"
          value={`${fmtHeight(profile.heightCm, units)} · ${fmtWeight(profile.weightKg, units)}`}
          onPress={() => router.push({ pathname: '/basics', params: { edit: '1' } })}
        />
        <Row label="Body measurements" onPress={() => router.push('/measurements')} />
        <Row label="Scan again with the camera" onPress={() => router.push('/scan/prep')} />
      </Card>

      <H2 style={s.head}>Help and legal</H2>
      <Card style={s.card}>
        <Row first label="Contact support" onPress={() => Linking.openURL(`mailto:${config.supportEmail}?subject=${encodeURIComponent(`${config.appName} app support`)}`).catch(() => {})} />
        <Row label="Privacy Policy" onPress={() => router.push('/legal/privacy')} />
        <Row label="Terms of Use" onPress={() => router.push('/legal/terms')} />
      </Card>

      <H2 style={s.head}>For Nyoni Couture tailors</H2>
      <Card style={s.card}>
        <Row first label="Tailor check" value="Compare a scan with your tape" onPress={() => router.push('/tailor')} />
      </Card>

      <H2 style={s.head}>Your data</H2>
      <Small style={{ marginBottom: space.sm, fontSize: 14, lineHeight: 20 }}>
        {config.appName} has no accounts. Your measurements and designs are stored only on this phone, and
        photos are never kept.
      </Small>
      {confirming ? (
        <View style={{ gap: space.sm }}>
          <Small style={{ color: c.warn, fontSize: 14 }}>
            This removes your measurements, sizes and suit designs. It cannot be undone.
          </Small>
          <Button kind="danger" label="Yes, delete everything" onPress={erase} />
          <Button kind="ghost" label="Cancel" onPress={() => setConfirming(false)} />
        </View>
      ) : (
        <Button kind="danger" label="Delete all my data" onPress={askErase} />
      )}

      <Small style={{ textAlign: 'center', marginTop: space.lg }}>
        {config.appName} {Constants.expoConfig?.version ?? '1.0.0'}
      </Small>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { marginTop: space.lg, marginBottom: space.sm },
  card: { paddingVertical: 0 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  rowLabel: { fontSize: 16, color: c.ink, flexShrink: 0 },
  rowValue: { fontSize: 14, color: c.muted, flexShrink: 1, textAlign: 'right' },
});
