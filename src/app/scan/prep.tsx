import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Card, Display, H2, Screen, Small } from '../../components/ui';
import { estimateFromBasics } from '../../lib/estimate';
import { scanAvailable } from '../../lib/api';
import { config } from '../../lib/config';
import { requestLevelPermission } from '../../lib/level';
import { goHome } from '../../lib/nav';
import { useStore } from '../../lib/store';
import { c, space } from '../../theme';

const TIPS = [
  ['Wear fitted clothes', 'A T-shirt and slim trousers, bare feet or socks. Take off jackets, hoodies and anything baggy.'],
  ['Prop your phone upright', 'Lean it on a shelf or chair at about hip height. Once it is steady, the camera starts by itself.'],
  ['Step back and follow the voice', 'Stand about 8 feet (2.5 m) away with your arms held out a little. The app counts down, takes both photos and tells you if one needs a retake.'],
];

export default function Prep() {
  const { profile, onboarded, setMeasurements } = useStore();
  const [permission, requestPermission] = useCameraPermissions();
  const blocked = permission && !permission.granted && !permission.canAskAgain;
  // Ask the service up front, so nobody props a phone and poses for a scan that cannot work.
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    scanAvailable().then((ok) => live && setAvailable(ok));
    return () => {
      live = false;
    };
  }, []);
  const down = available === false;

  const openCamera = async () => {
    // Ask for motion access on this tap too: mobile browsers only allow it from a tap.
    requestLevelPermission();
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
          {down ? (
            <>
              <Button label="Use an estimate for now" onPress={useEstimate} />
              <Button kind="ghost" label="Enter my measurements" onPress={() => router.push('/measurements')} />
            </>
          ) : (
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
          )}
        </>
      }>
      {down && (
        <View style={s.down}>
          <H2 style={{ color: c.warn }}>Photo scans are paused right now</H2>
          <Small style={{ fontSize: 14, lineHeight: 20, marginTop: 4, color: c.body }}>
            Our measuring service is not available. You can get a size from your height and weight
            now and scan later.
          </Small>
        </View>
      )}
      <Display>Prop it up. The camera does the rest.</Display>
      <Body style={{ marginTop: space.sm }}>
        Two hands-free photos: one facing the camera, one side-on. Turn your volume up to hear
        the prompts.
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
  down: { backgroundColor: c.warnBg, borderRadius: 16, padding: space.md, marginBottom: space.md },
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
