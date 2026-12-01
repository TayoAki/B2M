import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { ScanGlow } from '../../components/scan-glow';
import { Body, Button, Display, Screen } from '../../components/ui';
import { analyzeScan, clearScanSession, ISSUE_TEXT, type FrameIssue, type ScanResult } from '../../lib/scan';
import { blendScan, estimateFromBasics } from '../../lib/estimate';
import { goHome } from '../../lib/nav';
import { remindRemeasure } from '../../lib/notifications';
import { useStore } from '../../lib/store';
import { c, space } from '../../theme';

const logo = require('../../../assets/nyoni-logo.png');

export default function Analyzing() {
  const { profile, setMeasurements, notify } = useStore();
  const { issue } = useLocalSearchParams<{ issue?: FrameIssue }>();
  const [failed, setFailed] = useState<Extract<ScanResult, { ok: false }> | null>(null);

  useEffect(() => {
    // The photos were already read on the phone; this is just the maths, a moment's work.
    // A short pause lets the screen show before it runs.
    const t = setTimeout(() => {
      if (issue && ISSUE_TEXT[issue]) return setFailed({ ok: false, reason: 'unusable_photos', message: ISSUE_TEXT[issue] });
      const r = analyzeScan(profile.heightCm);
      if (!r.ok) return setFailed(r);
      // Until the scan is calibrated against tailors' tape measurements, its readings are
      // steadied with the height-and-weight estimate; calibrated readings are used as measured.
      const shown = r.calibrated ? r.measurements : blendScan(r.measurements, profile.heightCm, profile.weightKg);
      setMeasurements(shown, 'scan', r.observations, {
        at: Date.now(),
        method: r.method,
        shown,
        raw: r.raw,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        fit: profile.fit,
      }, { lengths: r.lengths ?? null, posture: r.posture ?? null });
      clearScanSession();
      if (notify.reminders) remindRemeasure();
      goHome();
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const retake = () => {
    clearScanSession();
    router.replace('/scan/capture');
  };
  const useEstimate = () => {
    clearScanSession();
    setMeasurements(estimateFromBasics(profile.heightCm, profile.weightKg), 'estimate');
    goHome();
  };

  if (failed) {
    const photos = failed.reason === 'unusable_photos';
    return (
      <Screen
        footer={
          <>
            {photos ? <Button label="Retake photos" onPress={retake} /> : null}
            <Button kind={photos ? 'ghost' : 'primary'} label="Use an estimate from height and weight" onPress={useEstimate} />
            {!photos ? <Button kind="ghost" label="Type my measurements" onPress={() => router.replace('/measurements')} /> : null}
          </>
        }>
        <Display style={{ marginTop: space.xl }}>{photos ? 'Those photos need a retake' : 'This phone couldn’t run the scan'}</Display>
        <Body style={{ marginTop: space.sm }}>
          {photos
            ? failed.message
            : 'The scan measures you on the phone itself, and this phone or browser couldn’t load the measuring part. Try again on a newer phone or another browser, or use an estimate for now. Your photos never left your phone.'}
        </Body>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md }}>
        <Image source={logo} accessibilityLabel="Nyoni Couture" style={{ width: 120, height: 66 }} resizeMode="contain" />
        <ScanGlow height={360} />
        <ActivityIndicator color={c.gold} />
        <Display style={{ fontSize: 30, lineHeight: 34, textAlign: 'center', color: c.goldLight }}>Reading your measurements</Display>
        <Body style={{ textAlign: 'center' }}>Worked out on this phone. Your photos never leave it.</Body>
      </View>
    </Screen>
  );
}
