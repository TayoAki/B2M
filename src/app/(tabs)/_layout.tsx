import { router, Tabs } from 'expo-router';
import React from 'react';
import { StreakCelebration } from '../../components/Streak';
import { TabBar } from '../../components/TabBar';
import { UndoBar } from '../../components/UndoBar';
import { colors } from '../../theme';

export default function TabLayout() {
  return (
    <>
      <StreakCelebration />
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      tabBar={({ state }) => (
        <TabBar
          tab={state.routes[state.index].name}
          onTab={(name) => router.navigate(name === 'index' ? '/' : `/${name}`)}
          onAdd={() => router.push('/expense')}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights' }} />
      <Tabs.Screen name="business" options={{ title: 'Business' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
      <UndoBar />
    </>
  );
}
