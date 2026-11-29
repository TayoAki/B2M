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

export function TabBar({ tab, onTab, onAdd, business = true, side = false }: { tab: string; onTab: (t: Tab) => void; onAdd: () => void; business?: boolean; side?: boolean }) {
  const insets = useSafeAreaInsets();
  if (side) return <SideBar tab={tab} onTab={onTab} onAdd={onAdd} business={business} />;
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

/** Desktop: the same places as the bottom bar, down the left side, with Add expense on top. Tools and Business both show. */
function SideBar({ tab, onTab, onAdd, business }: { tab: string; onTab: (t: Tab) => void; onAdd: () => void; business: boolean }) {
  const items: (typeof TABS)[number][] = [TABS[0], TABS[1], TOOLS_TAB, ...(business ? [TABS[2]] : []), TABS[3]];
  return (
    <View style={styles.side} accessibilityRole="tablist">
      <View style={styles.brand}>
        <View style={styles.brandDot}>
          <Ionicons name="ellipse" size={10} color={colors.onLime} />
        </View>
        <Text style={styles.brandText}>Leftover</Text>
      </View>
      <Pressable
        testID="add"
        accessibilityRole="button"
        accessibilityLabel="Add expense"
        onPress={() => {
          haptic.press();
          onAdd();
        }}
        style={({ pressed }) => [styles.sideAdd, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="add" size={22} color={colors.onLime} />
        <Text style={styles.sideAddText}>Add expense</Text>
      </Pressable>
      <View style={{ gap: 2 }}>
        {items.map((t) => {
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
              // react-native-web also passes `hovered`.
              style={(st) => [styles.sideItem, on && styles.sideOn, !on && (st as { hovered?: boolean }).hovered && styles.sideHover]}
            >
              <Ionicons name={on ? t.iconOn : t.icon} size={20} color={on ? colors.ink : colors.sub} />
              <Text style={[styles.sideLabel, { color: on ? colors.ink : colors.sub }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { width: 232, backgroundColor: colors.card, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.line, paddingHorizontal: 16, paddingVertical: 24, gap: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 },
  brandDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  sideAdd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: 24, backgroundColor: colors.lime },
  sideAddText: { fontSize: 15, fontWeight: '800', color: colors.onLime },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 12 },
  sideOn: { backgroundColor: colors.chip },
  sideHover: { backgroundColor: colors.bg },
  sideLabel: { fontSize: 15, fontWeight: '700' },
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
