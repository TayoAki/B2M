import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, CategoryIcon, Confirm, Field, Label } from '../components/ui';
import { uid } from '../lib/budget';
import { CATEGORIES, Category, CATEGORY_COLORS, CATEGORY_ICONS, IconName } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

export function CategoriesScreen() {
  const { new: startNew } = useLocalSearchParams<{ new?: string }>();
  const { state, updateSettings, deleteCategory } = useStore();
  const custom = state.settings.customCategories ?? [];
  const hidden = new Set(state.settings.hiddenCategories ?? []);
  const [editing, setEditing] = useState<Category | null>(startNew ? { id: '', label: '', icon: CATEGORY_ICONS[0], color: CATEGORY_COLORS[0], custom: true } : null);
  const [confirm, setConfirm] = useState<Category | null>(null);
  const counts = new Map<string, number>();
  for (const e of state.expenses) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);

  const save = () => {
    if (!editing || !editing.label.trim()) return;
    const c: Category = { ...editing, id: editing.id || `c-${uid()}`, label: editing.label.trim(), custom: true };
    const exists = custom.some((x) => x.id === c.id);
    updateSettings({ customCategories: exists ? custom.map((x) => (x.id === c.id ? c : x)) : [...custom, c] });
    haptic.success();
    setEditing(null);
  };
  const toggle = (id: string, show: boolean) => {
    haptic.select();
    const next = new Set(hidden);
    if (show) next.delete(id);
    else next.add(id);
    updateSettings({ hiddenCategories: [...next] });
  };
  const nameTaken = !!editing && [...CATEGORIES, ...custom].some((c) => c.id !== editing.id && c.label.toLowerCase() === editing.label.trim().toLowerCase());

  return (
    <RouteSheet title="Spending categories">
      {editing ? (
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <CategoryIcon category={{ ...editing, label: editing.label || 'New' }} size={48} />
            <Text style={[type.h2, { flex: 1 }]} numberOfLines={1}>{editing.label || 'New category'}</Text>
          </View>
          <Field testID="cat-name" label="Name" value={editing.label} onChangeText={(t) => setEditing({ ...editing, label: t })} placeholder="Kids, Pets, Hair…" maxLength={20} autoFocus />
          {nameTaken ? <Text style={[type.sub, { color: colors.coral, fontSize: 13 }]}>You already have a category with that name.</Text> : null}
          <View style={{ gap: space.xs }}>
            <Label>Icon</Label>
            <View style={styles.grid}>
              {CATEGORY_ICONS.map((ic) => (
                <Pressable
                  key={ic}
                  testID={`cat-icon-${ic}`}
                  accessibilityRole="radio"
                  accessibilityLabel={String(ic)}
                  accessibilityState={{ checked: editing.icon === ic }}
                  onPress={() => {
                    haptic.select();
                    setEditing({ ...editing, icon: ic as IconName });
                  }}
                  style={[styles.iconBtn, editing.icon === ic && { backgroundColor: editing.color + '2E', borderColor: editing.color }]}
                >
                  <Ionicons name={ic} size={20} color={editing.icon === ic ? editing.color : colors.ink} />
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ gap: space.xs }}>
            <Label>Colour</Label>
            <View style={styles.grid}>
              {CATEGORY_COLORS.map((c) => (
                <Pressable
                  key={c}
                  accessibilityRole="radio"
                  accessibilityLabel={`Colour ${c}`}
                  accessibilityState={{ checked: editing.color === c }}
                  onPress={() => {
                    haptic.select();
                    setEditing({ ...editing, color: c });
                  }}
                  style={[styles.swatch, { backgroundColor: c }, editing.color === c && styles.swatchOn]}
                >
                  {editing.color === c ? <Ionicons name="checkmark" size={18} color="#FFFFFF" /> : null}
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setEditing(null)} />
            <Button testID="cat-save" title="Save" style={{ flex: 1 }} disabled={!editing.label.trim() || nameTaken} onPress={save} />
          </View>
        </Card>
      ) : (
        <Button testID="cat-add" title="Add a category" onPress={() => setEditing({ id: '', label: '', icon: CATEGORY_ICONS[0], color: CATEGORY_COLORS[custom.length % CATEGORY_COLORS.length], custom: true })} />
      )}

      {custom.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Yours</Label>
          <Card style={{ paddingVertical: 4 }}>
            {custom.map((c, i) => (
              <View key={c.id} style={[styles.row, i < custom.length - 1 && styles.border]}>
                <CategoryIcon category={c} />
                <Pressable testID={`cat-edit-${c.label}`} accessibilityRole="button" accessibilityLabel={`Edit ${c.label}`} onPress={() => setEditing(c)} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
                  <Text style={[type.body, { fontWeight: '600' }]}>{c.label}</Text>
                  <Text style={[type.sub, { fontSize: 13 }]}>{counts.get(c.id) ?? 0} {(counts.get(c.id) ?? 0) === 1 ? 'expense' : 'expenses'}</Text>
                </Pressable>
                <Pressable testID={`cat-delete-${c.label}`} accessibilityRole="button" accessibilityLabel={`Remove ${c.label}`} onPress={() => setConfirm(c)} style={styles.del}>
                  <Ionicons name="trash-outline" size={20} color={colors.coral} />
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Label>Built in</Label>
        <Card style={{ paddingVertical: 4 }}>
          {CATEGORIES.map((c, i) => (
            <View key={c.id} style={[styles.row, i < CATEGORIES.length - 1 && styles.border]}>
              <CategoryIcon category={c} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }, hidden.has(c.id) && { color: colors.sub }]}>{c.label}</Text>
                {c.id === 'other' ? <Text style={[type.sub, { fontSize: 13 }]}>Always there</Text> : null}
              </View>
              {c.id !== 'other' ? (
                <Switch testID={`cat-show-${c.id}`} value={!hidden.has(c.id)} onValueChange={(v) => toggle(c.id, v)} trackColor={{ true: colors.accent, false: colors.line }} accessibilityLabel={`Show ${c.label}`} />
              ) : null}
            </View>
          ))}
        </Card>
        <Text style={[type.sub, { fontSize: 13 }]}>Hiding one only takes it off the list when you add spending. Past spending keeps it.</Text>
      </View>

      <Confirm
        visible={!!confirm}
        title={`Remove ${confirm?.label ?? ''}?`}
        message={`${counts.get(confirm?.id ?? '') ?? 0} expenses move to Other. You can recategorise them one by one.`}
        confirmLabel="Remove"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) deleteCategory(confirm.id);
          setConfirm(null);
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3, borderColor: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, minHeight: 56 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  del: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
