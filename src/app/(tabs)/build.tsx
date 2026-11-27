import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SuitPreview } from '../../components/figures';
import { Body, Button, Display, Eyebrow, Screen, Small } from '../../components/ui';
import { designSpec, designTitle, newDesign } from '../../lib/designs';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function Build() {
  const { designs } = useStore();

  if (designs.length === 0) {
    return (
      <Screen footer={<Button label="Start a design" onPress={() => router.push('/builder')} />}>
        <Eyebrow>Build a suit</Eyebrow>
        <Display style={{ marginTop: space.sm }}>Design it before you order it</Display>
        <Body style={{ marginTop: space.sm }}>
          Pick the cloth, lapel, pockets and trouser cut, and watch the suit change. You end up
          with a spec sheet, in your sizes, to hand to any tailor.
        </Body>
        <View style={s.empty}>
          <SuitPreview d={{ ...newDesign(), lapel: 'peak', pattern: 'pinstripe' }} height={300} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label="Start a new design" onPress={() => router.push('/builder')} />}>
      <Eyebrow>Build a suit</Eyebrow>
      <Display style={{ marginTop: space.sm }}>Your designs</Display>
      <View style={{ gap: space.sm, marginTop: space.md }}>
        {designs.map((d) => (
          <Pressable
            key={d.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${designTitle(d)}`}
            onPress={() => router.push({ pathname: '/builder', params: { id: d.id } })}
            style={({ pressed }) => [s.item, pressed && { opacity: 0.8 }]}>
            <View style={s.thumb}>
              <SuitPreview d={d} height={96} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{designTitle(d)}</Text>
              <Small numberOfLines={2}>{designSpec(d)[1].lines.slice(0, 3).join(' · ')}</Small>
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  empty: { alignItems: 'center', marginTop: space.lg, backgroundColor: '#EFEBE3', borderRadius: radius.md, paddingVertical: space.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: c.card,
    borderRadius: radius.md,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  thumb: { backgroundColor: '#EFEBE3', borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 6 },
  title: { fontSize: 16, fontWeight: '600', color: c.ink, marginBottom: 2 },
});
