import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import React from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { GlassCard, GoldButton, lux, LuxLink, LuxScreen, LuxSteps, LuxText, LuxTitle } from '../../components/lux';
import { config } from '../../lib/config';
import { estimateFromBasics } from '../../lib/estimate';
import { requestLevelPermission } from '../../lib/level';
import { goHome } from '../../lib/nav';
import { useStore } from '../../lib/store';

const TIPS: [string, string][] = [
  ['Wear fitted clothes', 'A T-shirt and slim trousers, bare feet or socks. Take off jackets, hoodies and anything baggy.'],
  ['Prop your phone upright', 'Lean it on a shelf or chair at about hip height. Once it is steady, the camera starts by itself.'],
  ['Step back and follow the voice', 'Stand about 8 feet (2.5 m) away with your arms held out a little. The app counts down, takes both photos and tells you if one needs a retake.'],
];

export default function Prep() {
  const { profile, onboarded, setMeasurements } = useStore();
  const [permission, requestPermission] = useCameraPermissions();
  const blocked = permission && !permission.granted && !permission.canAskAgain;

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
    <LuxScreen
      footer={
        <>
          {blocked ? (
            <GoldButton label="Allow the camera in Settings" icon="none" onPress={() => (Platform.OS === 'web' ? undefined : Linking.openSettings())} />
          ) : (
            <GoldButton label="Agree and open camera" icon="camera" onPress={openCamera} />
          )}
          <LuxLink label="Skip photos, estimate from height and weight" onPress={useEstimate} />
        </>
      }>
      {!onboarded ? <Text style={s.step}>Step 2 of 3: Instructions</Text> : null}
      <LuxTitle size={30}>{'Prop it up.\nThe camera does the rest.'}</LuxTitle>
      <LuxText>Two hands-free photos: one facing the camera, one side-on. Turn your volume up to hear the prompts.</LuxText>

      <View style={{ marginTop: 24 }}>
        <LuxSteps items={TIPS} />
      </View>

      <GlassCard title="Where your photos go" style={{ marginTop: 24 }}>
        Nowhere. Your measurements are worked out on this phone, and each photo is thrown away the
        moment it has been read. No photo is saved, uploaded or seen by anyone, including us. Only
        the measurements are kept. Tapping “Agree and open camera” means you agree to this.
      </GlassCard>

      {blocked ? (
        <LuxText style={{ color: lux.warn }}>
          Camera access is turned off for {config.appName}. Allow it in Settings, or skip the photos.
        </LuxText>
      ) : null}

      <View style={{ marginTop: 14 }}>
        <LuxLink underline label="I know my measurements, let me type them" onPress={() => router.push('/measurements')} />
      </View>
    </LuxScreen>
  );
}

const s = StyleSheet.create({
  step: { color: lux.gold, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 },
});
