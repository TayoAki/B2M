import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Display, Small } from '../components/ui';
import { loadInbox, type InboxMessage } from '../lib/fittings';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d} d ago` : new Date(iso).toLocaleDateString();
};

export default function Inbox() {
  const insets = useSafeAreaInsets();
  const { installId, inboxReadAt, markInboxRead } = useStore();
  const [messages, setMessages] = useState<InboxMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // What was unread when the screen opened stays marked until they leave.
  const [readBefore] = useState(inboxReadAt);

  const load = useCallback(async () => {
    const m = await loadInbox(installId);
    setFailed(m === null);
    if (m) setMessages(m);
  }, [installId]);

  useFocusEffect(
    useCallback(() => {
      load().then(markInboxRead);
    }, [load, markInboxRead]),
  );

  const open = (m: InboxMessage) => {
    if (m.url?.startsWith('/')) router.push(m.url as never);
    else if (m.url?.startsWith('https://')) WebBrowser.openBrowserAsync(m.url).catch(() => {});
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(), setRefreshing(false))} />}>
        <Display>Notifications</Display>
        <Small style={{ marginTop: 4 }}>Order and fitting updates, and offers if you turned them on.</Small>
        {messages === null && !failed && <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />}
        {failed && messages === null && <Body style={{ marginTop: space.lg }}>We couldn&apos;t load your notifications. Pull down to try again.</Body>}
        {messages?.length === 0 && <Body style={{ marginTop: space.md }}>Nothing yet. Updates about your orders and fittings will show up here.</Body>}
        {messages?.map((m) => {
          const unread = !readBefore || m.at > readBefore;
          return (
            <Pressable key={m.id} accessibilityRole={m.url ? 'button' : 'text'} onPress={() => open(m)} disabled={!m.url} style={({ pressed }) => [s.card, pressed && m.url ? { opacity: 0.75 } : null]}>
              {unread ? <View style={s.dot} accessibilityLabel="New" /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Text style={s.title} numberOfLines={2}>{m.title}</Text>
                  <Small>{ago(m.at)}</Small>
                </View>
                <Body style={{ fontSize: 15, lineHeight: 21 }}>{m.body}</Body>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  card: { flexDirection: 'row', gap: 10, backgroundColor: c.card, borderRadius: radius.md, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.gold, marginTop: 7 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: c.ink },
});
