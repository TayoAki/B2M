import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import React from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Card, Display, H2, Screen, Small } from '../../components/ui';
import { estimateFromBasics } from '../../lib/estimate';
import { config } from '../../lib/config';
import { goHome } from '../../lib/nav';
import { useStore } from '../../lib/store';
import { c, space } from '../../theme';

const TIPS = [
  ['Wear fitted clothes', 'A T-shirt and trousers. Take off jackets, hoodies and anything baggy.'],
  ['Prop your phone upright', 'About hip height and 8 feet (2.5 m) away, leaning on a shelf or chair.'],
  ['Fit your whole body in', 'Head to feet inside the outline, with a light behind the phone, not behind you.'],
];

export default function Prep() {
  const { profile, onboarded, setMeasurements } = useStore();
  const [permission, requestPermission] = useCameraPermissions();
  const blocked = permission && !permission.granted && !permission.canAskAgain;

  const openCamera = async () => {
    const p = permission?.granted ? permission : await requestPermission();
    if (p.granted) router.push('/scan/capture');
  };

  const useEstimate = () => {
    setMeasurements(estimateFromBasics(profile.heightCm, profile.weightKg), 'estimate');
    goHome();
  };

  return (
    <Screen
      back
      step={onboarded ? undefined : 'Step 2 of 3'}
      footer={
        <>
          {blocked ? (
            <Button
              label="Open Settings to allow the camera"
              onPress={() => (Platform.OS === 'web' ? undefined : Linking.openSettings())}
            />
          ) : (
            <Button label="Agree and open camera" onPress={openCamera} />
          )}
          <Button kind="ghost" label="Skip photos, estimate from height and weight" onPress={useEstimate} />
        </>
      }>
      <Display>Two photos, about a minute</Display>
      <Body style={{ marginTop: space.sm }}>
        One facing the camera, one turned sideways. A timer gives you time to step back.
      </Body>

      <View style={{ marginTop: space.lg, gap: space.md }}>
        {TIPS.map(([title, text], i) => (
          <View key={title} style={s.tip}>
            <View style={s.num}>
              <Text style={s.numText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <H2>{title}</H2>
              <Small style={{ fontSize: 14, lineHeight: 20 }}>{text}</Small>
            </View>
          </View>
        ))}
      </View>

      <Card style={{ marginTop: space.lg }}>
        <H2>Where your photos go</H2>
        <Small style={{ fontSize: 14, lineHeight: 20, marginTop: 4 }}>
          Your two photos, height and weight are sent to our AI service, which reads your
          measurements from them. The photos are deleted as soon as that is done. They are never
          saved, shared or used to train AI. Only the measurements stay, on this phone. Tapping{' “Agree and open camera” '}means you agree to this.
        </Small>
      </Card>

      {blocked ? (
        <Small style={{ marginTop: space.md, color: c.warn }}>
          Camera access is turned off for {config.appName}. Allow it in Settings, or skip the photos below.
        </Small>
      ) : null}

      <Button
        kind="ghost"
        label="I know my measurements, let me type them"
        onPress={() => router.push('/measurements')}
        style={{ marginTop: space.sm }}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  tip: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  numText: { fontSize: 14, fontWeight: '600', color: c.ink },
});
