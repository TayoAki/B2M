import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { closeRoute, DesktopPanel } from '../components/RouteSheet';
import { SheetHeader } from '../components/ui';
import { History } from '../screens/History';
import { colors } from '../theme';

export default function HistoryRoute() {
  return (
    <DesktopPanel>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
        <SheetHeader title="History" onClose={closeRoute} />
        <History hideTitle />
      </SafeAreaView>
    </DesktopPanel>
  );
}
