import React from 'react';
import { Text } from 'react-native';
import { BillsEditor } from '../components/BillsEditor';
import { RouteSheet } from '../components/RouteSheet';
import { type } from '../theme';

export function BillsScreen() {
  return (
    <RouteSheet title="Bills and subscriptions">
      <Text style={[type.sub, { fontSize: 15, lineHeight: 22 }]}>
        Each bill is set aside from the paycheck it falls in. Tap one to change its amount or due date.
      </Text>
      <BillsEditor />
    </RouteSheet>
  );
}
