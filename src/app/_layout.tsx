import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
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
  if (!ready) return <Loading />;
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
        <Stack.Screen name="expense" options={{ presentation: 'modal' }} />
        <Stack.Screen name="plan" options={{ presentation: 'modal' }} />
        <Stack.Screen name="bills" options={{ presentation: 'modal' }} />
        <Stack.Screen name="audit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="checkin" options={{ presentation: 'modal' }} />
        <Stack.Screen name="goal" options={{ presentation: 'modal' }} />
        <Stack.Screen name="lead" options={{ presentation: 'modal' }} />
        <Stack.Screen name="spend" options={{ presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ presentation: 'modal' }} />
        <Stack.Screen name="split" options={{ presentation: 'modal' }} />
        <Stack.Screen name="ready" options={{ presentation: 'modal' }} />
        <Stack.Screen name="wait" options={{ presentation: 'modal' }} />
        <Stack.Screen name="tools" options={{ presentation: 'modal' }} />
        <Stack.Screen name="year" options={{ presentation: 'modal' }} />
        <Stack.Screen name="debts" options={{ presentation: 'modal' }} />
        <Stack.Screen name="credit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="emergency" options={{ presentation: 'modal' }} />
        <Stack.Screen name="giving" options={{ presentation: 'modal' }} />
        <Stack.Screen name="baseline" options={{ presentation: 'modal' }} />
        <Stack.Screen name="windfall" options={{ presentation: 'modal' }} />
        <Stack.Screen name="streak" options={{ presentation: 'modal' }} />
        <Stack.Screen name="remind" options={{ presentation: 'modal' }} />
        <Stack.Screen name="notifications" options={{ presentation: 'modal' }} />
        <Stack.Screen name="invest" options={{ presentation: 'modal' }} />
        <Stack.Screen name="holding" options={{ presentation: 'modal' }} />
        <Stack.Screen name="fire" options={{ presentation: 'modal' }} />
        <Stack.Screen name="categories" options={{ presentation: 'modal' }} />
        <Stack.Screen name="networth" options={{ presentation: 'modal' }} />
        <Stack.Screen name="protect" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trips" options={{ presentation: 'modal' }} />
        <Stack.Screen name="together" options={{ presentation: 'modal' }} />
        <Stack.Screen name="features" options={{ presentation: 'modal' }} />
        <Stack.Screen name="funds" options={{ presentation: 'modal' }} />
        <Stack.Screen name="paycheck" options={{ presentation: 'modal' }} />
        <Stack.Screen name="ask" options={{ presentation: 'modal' }} />
        <Stack.Screen name="shortcuts" options={{ presentation: 'modal' }} />
        <Stack.Screen name="account" options={{ presentation: 'modal' }} />
        <Stack.Screen name="bank" options={{ presentation: 'modal' }} />
        <Stack.Screen name="how" options={{ presentation: 'modal' }} />
        <Stack.Screen name="ai" options={{ presentation: 'modal' }} />
        <Stack.Screen name="security" options={{ presentation: 'modal' }} />
        <Stack.Screen name="tune" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      {/* Reachable before and after onboarding: the email link opens it. */}
      <Stack.Screen name="signin" options={{ presentation: 'modal' }} />
    </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <AccountProvider>
          <View style={styles.frame}>
            <RootStack />
          </View>
          <StatusBar style="auto" />
        </AccountProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.bg, width: '100%', maxWidth: 520, alignSelf: 'center' },
});
