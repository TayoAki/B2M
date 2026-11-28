import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccountSync } from '../components/sync';
import { listenForTaps, permission, pushToken } from '../lib/notifications';
import { registerDevice } from '../lib/shop';
import { StoreProvider, useStore } from '../lib/store';
import { c } from '../theme';

// Keep the splash screen up until saved sizes have loaded, instead of flashing a blank screen.
SplashScreen.preventAutoHideAsync().catch(() => {});

/** Keeps the server's record of this phone (push token and choices) up to date. */
function NotificationSync() {
  const { ready, installId, notify } = useStore();
  const { reminders, orders, offers } = notify;
  useEffect(() => listenForTaps(), []);
  useEffect(() => {
    if (!ready || !installId) return;
    let live = true;
    (async () => {
      const wantsPush = orders || offers;
      const token = wantsPush && (await permission()) === 'granted' ? await pushToken() : null;
      if (live) await registerDevice(installId, token, { reminders, orders, offers });
    })();
    return () => {
      live = false;
    };
  }, [ready, installId, reminders, orders, offers]);
  return null;
}

function Gate() {
  const { ready } = useStore();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.paper }} />;
  return (
    <>
    <NotificationSync />
    <AccountSync />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
      <Stack.Screen name="scan/capture" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="scan/analyzing" options={{ animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="builder" options={{ presentation: 'modal' }} />
    </Stack>
    </>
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
