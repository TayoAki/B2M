import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Card, Label } from '../components/ui';
import { fmt } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { quickAdds } from '../lib/quickadd';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

/** Links that open Leftover ready to log. Shortcuts and Siri run them. */
export const expenseLink = (p: { amount?: number; category?: string; note?: string }) => {
  const q = [p.amount ? `amount=${p.amount}` : '', p.category ? `category=${encodeURIComponent(p.category)}` : '', p.note ? `note=${encodeURIComponent(p.note)}` : ''].filter(Boolean).join('&');
  return `leftover://expense${q ? `?${q}` : ''}`;
};

function LinkRow({ url, label, copied, onCopy }: { url: string; label: string; copied: boolean; onCopy: (url: string) => void }) {
  return (
    <Pressable testID={`copy-${label}`} accessibilityRole="button" accessibilityLabel={`Copy link for ${label}`} onPress={() => onCopy(url)} style={styles.link}>
      <Text style={styles.code} numberOfLines={2} selectable>
        {url}
      </Text>
      <Ionicons name={copied ? 'checkmark' : Platform.OS === 'web' ? 'copy-outline' : 'share-outline'} size={18} color={colors.accent} />
    </Pressable>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <Text style={[type.body, { flex: 1, fontSize: 15 }]}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

export function ShortcutsScreen() {
  const { state } = useStore();
  const [copied, setCopied] = useState<string | null>(null);
  const quick = quickAdds(state);
  const copy = async (url: string) => {
    haptic.select();
    try {
      if (Platform.OS === 'web') {
        await globalThis.navigator?.clipboard?.writeText(url);
        setCopied(url);
      } else await Share.share({ message: url });
    } catch {
      // Cancelled.
    }
  };

  return (
    <RouteSheet title="Faster logging">
      <MascotSays compact mood="happy" message="Log without opening the app: say it to Siri, tap a home screen button, or use a quick add." />

      <View style={{ gap: space.sm }}>
        <Label>Hey Siri, log spending</Label>
        <Card style={{ gap: space.md }}>
          <Steps
            steps={[
              'Open the Shortcuts app and tap + for a new shortcut.',
              'Add "Ask for Input", choose Number, and type "How much?"',
              'Add "Open URLs" and paste the link below, then put "Provided Input" after amount=',
              'Name the shortcut "Log spending". Now say "Hey Siri, log spending".',
            ]}
          />
          <LinkRow url="leftover://expense?amount=" label="log spending" copied={copied === 'leftover://expense?amount='} onCopy={copy} />
          <Text style={[type.sub, { fontSize: 13 }]}>Leftover opens with the amount filled in. Pick a category and tap Add.</Text>
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Hey Siri, ask Leftover</Label>
        <Card style={{ gap: space.md }}>
          <Steps
            steps={[
              'Make a new shortcut and add "Dictate Text".',
              'Add "Open URLs" with the link below, and put "Dictated Text" after q=',
              'Name it "Ask Leftover", then say "spent 12 on lunch" or "how much can I spend today?"',
            ]}
          />
          <LinkRow url="leftover://ask?q=" label="ask" copied={copied === 'leftover://ask?q='} onCopy={copy} />
        </Card>
      </View>

      {quick.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Your quick adds as shortcuts</Label>
          <Card style={{ gap: space.sm }}>
            <Text style={[type.sub, { fontSize: 13 }]}>Make a shortcut with Open URLs and one of these, then add it to your home screen for a one-tap button.</Text>
            {quick.map((q) => (
              <View key={q.id} style={{ gap: 4 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>
                  {q.label} · {fmt(q.amountCents, state.settings.currency, { trim: true })}
                </Text>
                <LinkRow url={expenseLink({ amount: q.amountCents / 100, category: q.category, note: q.note })} label={q.label} copied={copied === expenseLink({ amount: q.amountCents / 100, category: q.category, note: q.note })} onCopy={copy} />
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Label>Home screen widget</Label>
        <Card style={{ gap: space.sm }}>
          <Text style={type.body}>Shows what is left today and your streak. Tap it to log.</Text>
          <Steps
            steps={[
              'Touch and hold an empty spot on your home screen, then tap Edit and Add Widget.',
              'Search for Leftover, pick a size and tap Add Widget.',
            ]}
          />
          <Text style={[type.sub, { fontSize: 13 }]}>On the Lock Screen too: customize it and add the Leftover widget under the clock.</Text>
        </Card>
      </View>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.strong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { color: colors.onStrong, fontSize: 13, fontWeight: '800' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.chip, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 48 },
  code: { flex: 1, fontSize: 13, color: colors.ink, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
});
