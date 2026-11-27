import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Insights } from '../../screens/Insights';

export default function InsightsRoute() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <Insights />
    </SafeAreaView>
  );
}
