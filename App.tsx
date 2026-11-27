import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AddExpenseSheet } from './src/components/AddExpenseSheet';
import { Tab, TabBar } from './src/components/TabBar';
import { Expense } from './src/lib/budget';
import { History } from './src/screens/History';
import { Insights } from './src/screens/Insights';
import { Onboarding } from './src/screens/Onboarding';
import { Settings } from './src/screens/Settings';
import { Today } from './src/screens/Today';
import { StoreProvider, useStore } from './src/store';
import { colors } from './src/theme';

function Main() {
  const { state, ready } = useStore();
  const [tab, setTab] = useState<Tab>('today');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);

  if (!ready) return <View style={styles.root} />;
  if (!state.settings.onboarded) return <Onboarding />;

  const edit = (e: Expense) => {
    setEditing(e);
    setAdding(true);
  };

  return (
    <View style={styles.root}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {tab === 'today' && <Today onEdit={edit} />}
        {tab === 'history' && <History onEdit={edit} />}
        {tab === 'insights' && <Insights />}
        {tab === 'settings' && <Settings />}
      </SafeAreaView>
      <TabBar
        tab={tab}
        onTab={setTab}
        onAdd={() => {
          setEditing(null);
          setAdding(true);
        }}
      />
      <AddExpenseSheet visible={adding} editing={editing} onClose={() => setAdding(false)} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <View style={styles.frame}>
          <Main />
        </View>
        <StatusBar style="dark" />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.bg, width: '100%', maxWidth: 520, alignSelf: 'center' },
  root: { flex: 1, backgroundColor: colors.bg },
});
