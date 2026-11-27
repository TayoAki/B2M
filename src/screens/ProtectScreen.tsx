import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { Ring } from '../components/Ring';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Label } from '../components/ui';
import { shortDate } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { NOT_FOR_ME, PROTECT_GROUPS, protectionStatus } from '../lib/protection';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

const ICON = { done: 'checkmark-circle', skip: 'remove-circle-outline', review: 'refresh-circle', todo: 'ellipse-outline' } as const;

export function ProtectScreen() {
  const { state, updateTools } = useStore();
  const p = protectionStatus(state);
  const [open, setOpen] = useState<string | null>(p.next?.id ?? null);
  const mark = (id: string, value: number | null) => {
    updateTools((t) => {
      const next = { ...(t.protection ?? {}) };
      if (value === null) delete next[id];
      else next[id] = value;
      return { ...t, protection: next };
    });
  };

  const message =
    p.done === p.total
      ? 'Everything is in place. Look it over once a year, and after big changes like a move, a baby or a new job.'
      : p.done === 0
        ? 'Building wealth is half the job. The other half is making sure one bad day cannot take it away. Start with one.'
        : `${p.done} of ${p.total} done. ${p.next ? `Next up: ${p.next.title.toLowerCase()}.` : ''}`;

  return (
    <RouteSheet title="Protection checklist">
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <Ring size={96} stroke={12} track={colors.chip} total={Math.max(1, p.total)} segments={[{ value: p.done, color: colors.accent }]}>
          <Text testID="protect-count" style={styles.count}>
            {p.done}/{p.total}
          </Text>
        </Ring>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Own it, then protect it</Text>
          <Text style={[type.sub, { fontSize: 13 }]}>Insurance, paperwork and a few settings that keep one bad day from undoing years of work.</Text>
        </View>
      </Card>
      <MascotSays compact mood={p.done === p.total ? 'cheer' : 'happy'} message={message} />

      {PROTECT_GROUPS.map((g) => (
        <View key={g.id} style={{ gap: space.sm }}>
          <Label>{g.title}</Label>
          <Card style={{ paddingVertical: 4 }}>
            {p.items
              .filter((i) => i.group === g.id)
              .map((i, idx, arr) => {
                const expanded = open === i.id;
                const tone = i.status === 'done' ? colors.accent : i.status === 'review' ? colors.flame : colors.faint;
                return (
                  <View key={i.id} style={idx < arr.length - 1 && styles.border}>
                    <Pressable
                      testID={`protect-${i.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      accessibilityLabel={`${i.title}, ${i.status === 'done' ? 'done' : i.status === 'skip' ? 'not for me' : i.status === 'review' ? 'due for a review' : 'to do'}`}
                      onPress={() => {
                        haptic.select();
                        setOpen(expanded ? null : i.id);
                      }}
                      style={styles.row}
                    >
                      <Ionicons name={ICON[i.status]} size={24} color={tone} />
                      <View style={{ flex: 1 }}>
                        <Text style={[type.body, { fontWeight: '600' }, i.status === 'skip' && { color: colors.sub }]}>{i.title}</Text>
                        {i.status === 'done' && i.doneAt ? <Text style={[type.sub, { fontSize: 12 }]}>Done {shortDate(new Date(i.doneAt))}</Text> : null}
                        {i.status === 'done' && i.auto ? <Text style={[type.sub, { fontSize: 12 }]}>From your emergency fund</Text> : null}
                        {i.status === 'review' ? <Text style={[type.sub, { fontSize: 12, color: colors.flame }]}>A year since you checked</Text> : null}
                      </View>
                      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
                    </Pressable>
                    {expanded ? (
                      <View style={styles.detail}>
                        <Text style={type.sub}>{i.why}</Text>
                        <Text style={[type.sub, { color: colors.ink }]}>{i.how}</Text>
                        {!i.auto ? (
                          <View style={{ flexDirection: 'row', gap: space.sm }}>
                            {i.status === 'todo' || i.status === 'review' ? (
                              <>
                                <Button testID={`protect-done-${i.id}`} title={i.status === 'review' ? 'Still good' : 'I have this'} style={styles.btn} onPress={() => { haptic.success(); mark(i.id, new Date().getTime()); }} />
                                <Button testID={`protect-skip-${i.id}`} title="Not for me" variant="ghost" style={styles.btn} onPress={() => { haptic.select(); mark(i.id, NOT_FOR_ME); }} />
                              </>
                            ) : (
                              <Button testID={`protect-undo-${i.id}`} title="Undo" variant="ghost" style={styles.btn} onPress={() => { haptic.select(); mark(i.id, null); }} />
                            )}
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
          </Card>
        </View>
      ))}
      <Text style={styles.fine}>General information, not legal, tax or insurance advice. What you need depends on where you live and who depends on you.</Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  count: { fontSize: 22, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, minHeight: 52 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  detail: { gap: space.sm, paddingLeft: 36, paddingBottom: space.md },
  btn: { flex: 1, height: 44, paddingHorizontal: space.sm },
  fine: { ...type.sub, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
