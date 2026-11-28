import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { haptic } from '../lib/haptics';
import { addEvent, newId } from '../lib/household';
import { householdView, type SharedNote } from '../lib/householdData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { Card, Label } from './ui';

const ago = (ts: number) => {
  const m = Math.round((new Date().getTime() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
};

/** Notes and a shared checklist for the two of you: groceries to get, a bill to talk about, a reminder. */
export function SharedNotes() {
  const { state, updateHousehold } = useStore();
  const h = state.household!;
  const v = householdView(h);
  const [text, setText] = useState('');
  const [list, setList] = useState(true);
  const notes = v.notes;
  const open = notes.filter((n) => n.list && !n.done).length;

  const write = (n: Omit<SharedNote, 'eid' | 'at' | 'by' | 'createdBy' | 'createdAt'>) =>
    updateHousehold((x) => (x ? addEvent(x, n as never) : x));
  const add = () => {
    const t = text.trim();
    if (!t) return;
    write({ k: 'note', id: newId(), text: t.slice(0, 280), list, done: false });
    setText('');
    haptic.success();
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Label>Notes and list</Label>
        {open ? <Text style={[type.sub, { fontSize: 13 }]}>{open} to do</Text> : null}
      </View>
      <Card style={{ gap: space.sm }}>
        <View style={styles.compose}>
          <Pressable
            testID="note-kind"
            accessibilityRole="switch"
            accessibilityState={{ checked: list }}
            accessibilityLabel={list ? 'Adding to the list' : 'Writing a note'}
            onPress={() => {
              haptic.select();
              setList(!list);
            }}
            style={styles.kind}
          >
            <Ionicons name={list ? 'checkbox-outline' : 'chatbubble-outline'} size={22} color={colors.accent} />
          </Pressable>
          <TextInput
            testID="note-text"
            value={text}
            onChangeText={setText}
            placeholder={list ? 'Add to the list: milk, birthday gift…' : `Write a note for ${v.partnerName ?? 'your partner'}`}
            placeholderTextColor={colors.faint}
            maxLength={280}
            returnKeyType="send"
            onSubmitEditing={add}
            accessibilityLabel="Note"
            style={styles.input}
          />
          <Pressable testID="note-add" accessibilityRole="button" accessibilityLabel="Add note" disabled={!text.trim()} onPress={add} style={[styles.send, !text.trim() && { opacity: 0.35 }]}>
            <Ionicons name="arrow-up" size={20} color={colors.onStrong} />
          </Pressable>
        </View>
        {notes.length === 0 ? (
          <Text style={[type.sub, { fontSize: 13 }]}>A shared list and quick notes. Both of you see them, encrypted like everything else here.</Text>
        ) : (
          notes.slice(0, 30).map((n, i) => {
            const mine = n.createdBy === h.me;
            const who = mine ? 'You' : (v.members.get(n.createdBy) ?? 'Partner');
            return (
              <View key={n.id} style={[styles.row, i < Math.min(30, notes.length) - 1 && styles.border]}>
                {n.list ? (
                  <Pressable
                    testID={`note-check-${n.text}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: n.done }}
                    accessibilityLabel={n.text}
                    onPress={() => {
                      haptic.select();
                      write({ k: 'note', id: n.id, text: n.text, list: true, done: !n.done });
                    }}
                    style={styles.check}
                  >
                    <Ionicons name={n.done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={n.done ? colors.accent : colors.faint} />
                  </Pressable>
                ) : (
                  <View style={[styles.check, { justifyContent: 'flex-start', paddingTop: 2 }]}>
                    <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.sub} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text testID={`note-${n.text}`} style={[type.body, n.done && styles.done]}>{n.text}</Text>
                  <Text style={[type.sub, { fontSize: 12 }]}>
                    {who} · {ago(n.createdAt)}
                  </Text>
                </View>
                <Pressable
                  testID={`note-delete-${n.text}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${n.text}`}
                  onPress={() => {
                    haptic.select();
                    updateHousehold((x) => (x ? addEvent(x, { k: 'delete', id: n.id } as never) : x));
                  }}
                  style={styles.check}
                >
                  <Ionicons name="close" size={18} color={colors.faint} />
                </Pressable>
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  compose: { flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: colors.chip, borderRadius: radius.pill, paddingLeft: 2, paddingRight: 4 },
  kind: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, fontSize: 16, color: colors.ink, minHeight: 44, paddingVertical: 8 },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.strong, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, minHeight: 52 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  done: { color: colors.sub, textDecorationLine: 'line-through' },
});
