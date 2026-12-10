// People on this phone: measure someone else without losing your own sizes. Each person has
// their own height, weight, scan and sizes; the app shows whoever is selected. Only the
// phone's owner ("You") is backed up to the signed-in account.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Card, Display, H2, Screen, Small } from '../components/ui';
import { suitSize } from '../lib/sizing';
import { ME, useStore, type Person } from '../lib/store';
import type { Profile } from '../lib/types';
import { c, radius, space } from '../theme';

const sizeLine = (p: Profile) => {
  if (!p.measurements) return 'No sizes yet';
  const sz = suitSize(p.measurements, p.heightCm, p.fit);
  return `Jacket ${sz.jacketLabel} · Trousers ${sz.trouserLabel}`;
};

export default function People() {
  const { personId, personName, profile, others, addPerson, switchPerson, renamePerson, removePerson } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const everyone: (Person & { now: boolean })[] = [
    { id: personId, name: personName, profile, now: true },
    ...others.map((o) => ({ ...o, now: false })),
  ].sort((a, b) => (a.id === ME ? -1 : b.id === ME ? 1 : 0));

  const startNew = () => {
    if (!name.trim()) return;
    addPerson(name);
    setName('');
    setAdding(false);
    // Their own basics and scan, like the first time through.
    router.push('/basics');
  };
  const pick = (id: string) => {
    if (id !== personId) switchPerson(id);
    router.replace('/');
  };
  const remove = (p: Person) => {
    const go = () => removePerson(p.id);
    if (Platform.OS === 'web') return go();
    Alert.alert(`Remove ${p.name}?`, 'Their sizes are deleted from this phone. Your own sizes stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen back footer={adding ? null : <Button label="Add a person" onPress={() => setAdding(true)} />}>
      <Display>People</Display>
      <Body style={{ marginTop: space.sm }}>
        Measure someone else, a partner, a son, a groom and his groomsmen, without losing your own sizes. Pick who you&apos;re shopping for and the app uses their sizes.
      </Body>

      {adding ? (
        <Card style={{ marginTop: space.lg }}>
          <H2>Who are you measuring?</H2>
          <TextInput
            accessibilityLabel="Their name"
            placeholder="Their first name"
            placeholderTextColor={c.muted}
            value={name}
            onChangeText={setName}
            autoFocus
            returnKeyType="next"
            onSubmitEditing={startNew}
            style={s.input}
          />
          <Small style={{ marginTop: space.sm }}>Next you enter their height and weight, then they do the photo scan.</Small>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Button kind="ghost" label="Cancel" onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button label="Continue" onPress={startNew} disabled={!name.trim()} style={{ flex: 1.4 }} />
          </View>
        </Card>
      ) : null}

      <View style={{ gap: space.sm, marginTop: space.lg }}>
        {everyone.map((p) => (
          <View key={p.id} style={[s.person, p.now && s.personOn]}>
            {editing === p.id ? (
              <View style={{ gap: space.sm }}>
                <TextInput accessibilityLabel="Name" value={draft} onChangeText={setDraft} autoFocus style={s.input} />
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button kind="ghost" label="Cancel" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                  <Button label="Save" onPress={() => (renamePerson(p.id, draft), setEditing(null))} disabled={!draft.trim()} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel={`Show ${p.name}'s sizes`} onPress={() => pick(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <View style={[s.avatar, p.now && s.avatarOn]}>
                    <Text style={[s.avatarText, p.now && { color: c.night }]}>{p.name.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name}>
                      {p.name}
                      {p.id === ME ? <Text style={s.tag}>  this phone&apos;s owner</Text> : null}
                    </Text>
                    <Small>{sizeLine(p.profile)}</Small>
                  </View>
                  <Text style={s.state}>{p.now ? 'Showing' : 'Show ›'}</Text>
                </Pressable>
                <View style={s.actions}>
                  <Text accessibilityRole="button" style={s.action} onPress={() => (setDraft(p.name), setEditing(p.id))}>
                    Rename
                  </Text>
                  {p.now ? (
                    <Text accessibilityRole="button" style={s.action} onPress={() => router.push('/scan/prep')}>
                      {p.profile.measurements ? 'Scan again' : 'Scan now'}
                    </Text>
                  ) : null}
                  {p.id !== ME && !p.now ? (
                    <Text accessibilityRole="button" style={[s.action, { color: c.danger }]} onPress={() => remove(p)}>
                      Remove
                    </Text>
                  ) : null}
                </View>
              </>
            )}
          </View>
        ))}
      </View>
      <Small style={{ marginTop: space.md }}>
        Everyone&apos;s sizes stay on this phone. Only yours are saved to your account when you sign in.
      </Small>
    </Screen>
  );
}

const s = StyleSheet.create({
  input: { minHeight: 50, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper, color: c.ink, paddingHorizontal: 14, fontSize: 17, marginTop: space.sm },
  person: { padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  personOn: { borderColor: c.gold },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  avatarOn: { backgroundColor: c.gold },
  avatarText: { color: c.gold, fontSize: 18, fontWeight: '700' },
  name: { color: c.ink, fontSize: 17, fontWeight: '600' },
  tag: { color: c.muted, fontSize: 12, fontWeight: '400' },
  state: { color: c.chalk, fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: space.lg, marginTop: space.sm, paddingLeft: 58 },
  action: { color: c.chalk, fontSize: 14, fontWeight: '600', paddingVertical: 4 },
});
