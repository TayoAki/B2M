import React from 'react';
import { Text } from 'react-native';
import { FeaturePicker } from '../components/FeaturePicker';
import { RouteSheet } from '../components/RouteSheet';
import { featuresOf } from '../lib/budget';
import { useStore } from '../store';
import { type } from '../theme';

export function FeaturesScreen() {
  const { state, updateSettings } = useStore();
  return (
    <RouteSheet title="What you want help with">
      <Text style={type.sub}>Switch something off and it leaves the app. Nothing you added is deleted, and it comes back when you switch it on again.</Text>
      <FeaturePicker value={featuresOf(state.settings)} onChange={(f) => updateSettings({ features: f })} />
    </RouteSheet>
  );
}
