import { router, Tabs } from 'expo-router';
import React from 'react';
import { StreakCelebration } from '../../components/Streak';
import { TabBar } from '../../components/TabBar';
import { UndoBar } from '../../components/UndoBar';
import { featuresOf } from '../../lib/budget';
import { useWide } from '../../lib/layout';
import { useStore } from '../../store';
import { colors } from '../../theme';

export default function TabLayout() {
  const { state } = useStore();
  const business = featuresOf(state.settings).business;
  const wide = useWide();
  return (
    <>
      <StreakCelebration />
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, tabBarPosition: wide ? 'left' : 'bottom' }}
      tabBar={({ state }) => (
        <TabBar
          tab={state.routes[state.index].name}
          onTab={(name) => (name === 'tools' ? router.push('/tools') : router.navigate(name === 'index' ? '/' : `/${name}`))}
          onAdd={() => router.push('/expense')}
          business={business}
          side={wide}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights' }} />
      <Tabs.Screen name="business" options={{ title: 'Business', href: business ? undefined : null }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
      <UndoBar />
    </>
  );
}
