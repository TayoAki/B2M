import { InstrumentSerif_400Regular, useFonts } from '@expo-google-fonts/instrument-serif';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../lib/store';
import { c } from '../theme';

function Gate() {
  const { ready } = useStore();
  const [fontsLoaded] = useFonts({ InstrumentSerif_400Regular });
  if (!ready || !fontsLoaded) return <View style={{ flex: 1, backgroundColor: c.paper }} />;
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
