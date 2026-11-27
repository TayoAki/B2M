import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Settings } from '../../screens/Settings';

export default function SettingsRoute() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <Settings />
    </SafeAreaView>
  );
}
