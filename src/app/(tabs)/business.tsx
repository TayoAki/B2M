import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Business } from '../../screens/Business';

export default function BusinessRoute() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <Business />
    </SafeAreaView>
  );
}
