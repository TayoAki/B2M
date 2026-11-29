import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { useWide } from '../lib/layout';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GoalAutopilot } from '../components/GoalAutopilot';
import { Loading } from '../components/Loading';
import { NotificationBridge } from '../components/NotificationBridge';
import { PriceBridge } from '../components/PriceBridge';
import { HouseholdBridge } from '../components/HouseholdBridge';
import { InviteCatcher } from '../components/InviteCatcher';
import { WidgetBridge } from '../components/WidgetBridge';
import { AccountProvider } from '../components/Account';
import { StoreProvider, useStore } from '../store';
import { colors } from '../theme';

function RootStack() {
  const { state, ready } = useStore();
  const wide = useWide();
  if (!ready) return <Loading />;
  // Desktop: sheets open as a panel over the page they came from.
  const sheet = wide ? ({ presentation: 'transparentModal', animation: 'none' } as const) : ({ presentation: 'modal' } as const);
  const onboarded = state.settings.onboarded;
  return (
    <>
      <NotificationBridge />
      <GoalAutopilot />
      <PriceBridge />
      <HouseholdBridge />
      <InviteCatcher />
      <WidgetBridge />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!onboarded} redirectTo="/">
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
      </Stack.Protected>
      {/* Explicit, or the sign-in screen (also open) could be picked instead of onboarding. */}
      <Stack.Protected guard={onboarded} redirectTo="/onboarding">
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="expense" options={sheet} />
        <Stack.Screen name="plan" options={sheet} />
        <Stack.Screen name="bills" options={sheet} />
        <Stack.Screen name="audit" options={sheet} />
        <Stack.Screen name="checkin" options={sheet} />
        <Stack.Screen name="goal" options={sheet} />
        <Stack.Screen name="lead" options={sheet} />
        <Stack.Screen name="spend" options={sheet} />
        <Stack.Screen name="history" options={sheet} />
        <Stack.Screen name="split" options={sheet} />
        <Stack.Screen name="ready" options={sheet} />
        <Stack.Screen name="wait" options={sheet} />
        <Stack.Screen name="tools" options={sheet} />
        <Stack.Screen name="year" options={sheet} />
        <Stack.Screen name="debts" options={sheet} />
        <Stack.Screen name="credit" options={sheet} />
        <Stack.Screen name="emergency" options={sheet} />
        <Stack.Screen name="giving" options={sheet} />
        <Stack.Screen name="baseline" options={sheet} />
        <Stack.Screen name="windfall" options={sheet} />
        <Stack.Screen name="streak" options={sheet} />
        <Stack.Screen name="remind" options={sheet} />
        <Stack.Screen name="notifications" options={sheet} />
        <Stack.Screen name="invest" options={sheet} />
        <Stack.Screen name="holding" options={sheet} />
        <Stack.Screen name="fire" options={sheet} />
        <Stack.Screen name="categories" options={sheet} />
        <Stack.Screen name="networth" options={sheet} />
        <Stack.Screen name="protect" options={sheet} />
        <Stack.Screen name="trips" options={sheet} />
        <Stack.Screen name="together" options={sheet} />
        <Stack.Screen name="features" options={sheet} />
        <Stack.Screen name="funds" options={sheet} />
        <Stack.Screen name="paycheck" options={sheet} />
        <Stack.Screen name="ask" options={sheet} />
        <Stack.Screen name="shortcuts" options={sheet} />
        <Stack.Screen name="account" options={sheet} />
        <Stack.Screen name="bank" options={sheet} />
        <Stack.Screen name="how" options={sheet} />
        <Stack.Screen name="ai" options={sheet} />
        <Stack.Screen name="security" options={sheet} />
        <Stack.Screen name="tune" options={sheet} />
      </Stack.Protected>
      {/* Reachable before and after onboarding: the email link opens it. */}
      <Stack.Screen name="signin" options={sheet} />
    </Stack>
    </>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const wide = useWide();
  return <View style={[styles.frame, wide && styles.frameWide]}>{children}</View>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <AccountProvider>
          <Frame>
            <RootStack />
          </Frame>
          <StatusBar style="auto" />
        </AccountProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.bg, width: '100%', maxWidth: 520, alignSelf: 'center' },
  // Desktop: the whole window; pages and sheets size themselves.
  frameWide: { maxWidth: '100%' },
});
