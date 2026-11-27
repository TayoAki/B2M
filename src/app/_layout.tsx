import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../lib/store';
import { c } from '../theme';

function Gate() {
  const { ready } = useStore();
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.paper }} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
      <Stack.Screen name="scan/capture" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="scan/analyzing" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="builder" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <Gate />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
