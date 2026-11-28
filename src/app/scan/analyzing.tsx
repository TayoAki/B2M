import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { BodyFigure } from '../../components/figures';
import { Body, Button, Display, Screen } from '../../components/ui';
import { analyzeScan, clearScanSession, type ScanResult } from '../../lib/api';
import { blendScan, estimateFromBasics } from '../../lib/estimate';
import { goHome } from '../../lib/nav';
import { remindRemeasure } from '../../lib/notifications';
import { useStore } from '../../lib/store';
import { MEASUREMENT_KEYS } from '../../lib/types';
import { c, space } from '../../theme';

export default function Analyzing() {
  const { profile, setMeasurements, notify } = useStore();
  const [tick, setTick] = useState(0);
  const [failed, setFailed] = useState<Extract<ScanResult, { ok: false }> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1100);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let live = true;
    analyzeScan(profile.heightCm, profile.weightKg).then((r) => {
      if (!live) return;
      if (r.ok) {
        // AI-only readings are steadied with the height-and-weight estimate; calibrated
        // geometry readings are used as measured.
        const shown = r.method === 'ai' ? blendScan(r.measurements, profile.heightCm, profile.weightKg) : r.measurements;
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
      } else {
        setFailed(r);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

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
    const busy = failed.reason === 'busy';
    return (
      <Screen
        footer={
          <>
            {photos ? (
              <Button label="Retake photos" onPress={retake} />
            ) : (
              <Button label="Try again" onPress={() => {
                  setFailed(null);
                  setAttempt((n) => n + 1);
                }} />
            )}
            <Button kind="ghost" label="Use an estimate from height and weight" onPress={useEstimate} />
          </>
        }>
        <Display style={{ marginTop: space.xl }}>
          {photos ? 'Those photos need a retake' : busy ? 'Too many scans for now' : 'The scan isn’t working right now'}
        </Display>
        <Body style={{ marginTop: space.sm }}>
          {photos
            ? failed.message
            : busy
              ? 'There have been a lot of scans from this network in the last hour. Try again later, or use an estimate for now.'
              : 'Our measuring service had a problem, not your photos. Try again in a few minutes, or use an estimate for now. Your photos were not kept.'}
        </Body>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <BodyFigure height={280} highlight={MEASUREMENT_KEYS[tick % MEASUREMENT_KEYS.length]} />
        <ActivityIndicator color={c.ink} />
        <Display style={{ fontSize: 30, lineHeight: 34, textAlign: 'center' }}>Reading your measurements</Display>
        <Body style={{ textAlign: 'center' }}>This can take up to a minute. Keep the app open.</Body>
      </View>
    </Screen>
  );
}
