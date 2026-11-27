import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconName } from '../lib/categories';
import { colors } from '../theme';
import { haptic } from '../lib/haptics';

export type Tab = 'index' | 'insights' | 'business' | 'tools' | 'settings';

const TABS: { id: Tab; label: string; icon: IconName; iconOn: IconName }[] = [
  { id: 'index', label: 'Today', icon: 'sunny-outline', iconOn: 'sunny' },
  { id: 'insights', label: 'Insights', icon: 'pie-chart-outline', iconOn: 'pie-chart' },
  { id: 'business', label: 'Business', icon: 'briefcase-outline', iconOn: 'briefcase' },
  { id: 'settings', label: 'Settings', icon: 'settings-outline', iconOn: 'settings' },
];
// Without business mode, its place in the bar opens the money toolkit instead.
const TOOLS_TAB = { id: 'tools' as Tab, label: 'Tools', icon: 'construct-outline' as IconName, iconOn: 'construct' as IconName };

export function TabBar({ tab, onTab, onAdd, business = true }: { tab: string; onTab: (t: Tab) => void; onAdd: () => void; business?: boolean }) {
  const insets = useSafeAreaInsets();
  const tabs = business ? TABS : TABS.map((t) => (t.id === 'business' ? TOOLS_TAB : t));
  const item = (t: (typeof TABS)[number]) => {
    const on = tab === t.id;
    return (
      <Pressable
        key={t.id}
        testID={`tab-${t.id === 'index' ? 'today' : t.id}`}
        accessibilityRole="tab"
        accessibilityLabel={t.label}
        accessibilityState={{ selected: on }}
        onPress={() => {
          haptic.select();
          onTab(t.id);
        }}
        style={styles.item}
      >
        <Ionicons name={on ? t.iconOn : t.icon} size={23} color={on ? colors.ink : colors.faint} />
        <Text style={[styles.label, { color: on ? colors.ink : colors.sub }]} maxFontSizeMultiplier={1.2}>{t.label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {tabs.slice(0, 2).map(item)}
      <View style={styles.item}>
        <Pressable
          testID="add"
          accessibilityRole="button"
          accessibilityLabel="Add expense"
          onPress={() => {
            haptic.press();
            onAdd();
          }}
          style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.94 }] }]}
        >
          <Ionicons name="add" size={34} color={colors.onLime} />
        </Pressable>
      </View>
      {tabs.slice(2).map(item)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  item: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 11, fontWeight: '600' },
  add: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -30,
    borderWidth: 5,
    borderColor: colors.card,
  },
});
