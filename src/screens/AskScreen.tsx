import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { DesktopPanel } from '../components/RouteSheet';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Mascot } from '../components/Mascot';
import { useVoice } from '../components/useVoice';
import { SheetHeader } from '../components/ui';
import { ask, SUGGESTIONS, type AskAction } from '../lib/ask';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

type Message = { id: number; from: 'me' | 'nia'; text: string; actions?: AskAction[]; expenseId?: string; undone?: boolean };

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Say what you want in plain English: Nia logs it, answers it, or opens the right tool. */
export function AskScreen() {
  const { q, voice: voiceParam } = useLocalSearchParams<{ q?: string; voice?: string }>();
  const { state, addExpense, deleteExpense } = useStore();
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: 'nia', text: 'Hi! Tell me what you spent, ask me anything about your money, or tell me what you want to do.' }]);
  const [text, setText] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const nextId = useRef(1);
  const askedLink = useRef(false);

  // fromLink: opened by Siri or a Shortcut, before any tap, so no vibration (browsers block it then).
  const send = (raw: string, fromLink = false) => {
    const t = raw.trim();
    if (!t) return;
    const reply = ask(t, state);
    let expenseId: string | undefined;
    if (reply.log) expenseId = addExpense(reply.log);
    if (!fromLink) {
      if (reply.log) haptic.success();
      else haptic.select();
    }
    setMessages((m) => [...m, { id: nextId.current++, from: 'me', text: t }, { id: nextId.current++, from: 'nia', text: reply.text, actions: reply.actions, expenseId }]);
    setText('');
  };

  // Talk instead of typing: what you say is sent when you stop.
  const voice = useVoice((t) => send(t, true));
  const startedVoice = useRef(false);
  useEffect(() => {
    if (voiceParam !== '1' || startedVoice.current || !voice.available) return;
    startedVoice.current = true;
    const t = setTimeout(() => voice.start(), 300);
    return () => clearTimeout(t);
  }, [voiceParam, voice]);

  // A question from a link or Shortcut: leftover://ask?q=spent%2012%20on%20lunch
  useEffect(() => {
    if (!q || askedLink.current) return;
    askedLink.current = true;
    const t = setTimeout(() => send(q, true), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const act = (m: Message, a: AskAction) => {
    haptic.select();
    if (a.kind === 'undo' && m.expenseId) {
      deleteExpense(m.expenseId);
      setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, undone: true, text: 'Undone. Nothing was logged.', actions: [] } : x)));
      return;
    }
    if (a.kind === 'edit' && m.expenseId) {
      router.push({ pathname: '/expense', params: { id: m.expenseId } });
      return;
    }
    if (a.href) router.push((a.params ? { pathname: a.href, params: a.params } : a.href) as Href);
  };

  return (
    <DesktopPanel onClose={close}>
      <SafeAreaView style={styles.wrap} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SheetHeader title="Ask Nia" onClose={close} />
          <ScrollView
            ref={scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          >
            {messages.map((m) =>
              m.from === 'me' ? (
                <View key={m.id} style={styles.mine}>
                  <Text style={styles.mineText}>{m.text}</Text>
                </View>
              ) : (
                <View key={m.id} style={styles.niaRow}>
                  <Mascot size={36} mood="happy" />
                  <View style={{ flex: 1, gap: 8 }}>
                    <View style={styles.nia}>
                      <Text testID="ask-reply" style={type.body}>
                        {m.text}
                      </Text>
                    </View>
                    {m.actions?.length ? (
                      <View style={styles.actions}>
                        {m.actions.map((a) => (
                          <Pressable key={a.label} testID={`ask-action-${a.label}`} accessibilityRole="button" onPress={() => act(m, a)} style={styles.action}>
                            <Text style={styles.actionText}>{a.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </View>
              ),
            )}
            {messages.length === 1 ? (
              <View style={styles.suggestions}>
                {SUGGESTIONS.map((s) => (
                  <Pressable key={s} testID={`ask-try-${s}`} accessibilityRole="button" onPress={() => send(s)} style={styles.suggestion}>
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.bar}>
            {voice.available ? (
              <Pressable
                testID="ask-mic"
                accessibilityRole="button"
                accessibilityLabel={voice.listening ? 'Stop listening' : 'Speak'}
                onPress={() => (voice.listening ? voice.stop() : voice.start())}
                style={[styles.mic, voice.listening && styles.micOn]}
              >
                <Ionicons name={voice.listening ? 'stop' : 'mic'} size={20} color={voice.listening ? colors.onCoral : colors.ink} />
              </Pressable>
            ) : null}
            <TextInput
              testID="ask-input"
              value={voice.listening ? voice.partial : text}
              onChangeText={setText}
              placeholder={voice.listening ? 'Listening… say "spent 12 on lunch"' : 'Try "spent 12 on lunch"'}
              placeholderTextColor={colors.faint}
              returnKeyType="send"
              onSubmitEditing={() => send(text)}
              accessibilityLabel="Ask Nia"
              maxLength={200}
              autoFocus={!q}
              style={styles.input}
            />
            <Pressable
              testID="ask-send"
              accessibilityRole="button"
              accessibilityLabel="Send"
              disabled={!text.trim()}
              onPress={() => send(text)}
              style={[styles.send, !text.trim() && { opacity: 0.35 }]}
            >
              <Ionicons name="arrow-up" size={22} color={colors.onStrong} />
            </Pressable>
          </View>
          {voice.error ? (
            <Text testID="ask-voice-error" style={[styles.fine, { color: colors.coral }]}>
              {voice.error}
            </Text>
          ) : null}
          <Text style={styles.fine}>{voice.available ? 'Your phone turns speech into text (Apple or Google may help). ' : ''}What you say is understood on your phone, not by an AI service.</Text>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </DesktopPanel>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.md, gap: space.md, paddingBottom: space.lg },
  mine: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: colors.strong, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  mineText: { color: colors.onStrong, fontSize: 16 },
  niaRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', maxWidth: '92%' },
  nia: { backgroundColor: colors.card, borderRadius: 20, borderTopLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.accent, justifyContent: 'center' },
  actionText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  suggestion: { minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, justifyContent: 'center' },
  suggestionText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: space.md,
    paddingLeft: space.md,
    paddingRight: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  input: { flex: 1, fontSize: 16, color: colors.ink, minHeight: 52 },
  mic: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip, marginLeft: -8 },
  micOn: { backgroundColor: colors.coral },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.strong, alignItems: 'center', justifyContent: 'center' },
  fine: { ...type.sub, fontSize: 12, textAlign: 'center', paddingVertical: space.sm },
});
