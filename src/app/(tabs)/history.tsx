import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { History } from '../../screens/History';

export default function HistoryRoute() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <History />
    </SafeAreaView>
  );
}
