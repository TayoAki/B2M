import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Today } from '../../screens/Today';

export default function TodayRoute() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <Today />
    </SafeAreaView>
  );
}
