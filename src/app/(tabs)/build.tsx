import { router } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Display, Logo, Screen, Small } from '../../components/ui';
import { designSpec, designTitle } from '../../lib/designs';
import { config } from '../../lib/config';
import { photoSource } from '../../lib/photos';
import { FLAT_PRICE, money } from '../../lib/pricing';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function Build() {
  const { designs } = useStore();

  if (designs.length === 0) {
    return (
      <Screen footer={<Button label="Start a design" onPress={() => router.push('/builder')} />}>
        <Logo />
        <Display style={{ marginTop: space.sm }}>Design it before you order it</Display>
        <Body style={{ marginTop: space.sm }}>
          Pick the cloth, lapel, pockets and trouser cut, and see a photo of your suit update as
          you go. Then order it: book a bespoke appointment and a Nyoni tailor makes it to your
          measurements.
        </Body>
        <View style={s.flat}>
          <Text style={s.flatPrice}>{money(FLAT_PRICE)}</Text>
          <Small style={{ flex: 1 }}>One price for any suit you build: any cloth, two- or three-piece, every style option and a monogram.</Small>
        </View>
        <View style={s.empty}>
          <Image
            source={require('../../../assets/sample-suit.jpg')}
            accessibilityLabel="Example: a charcoal pinstripe double-breasted suit"
            style={s.sample}
            resizeMode="contain"
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label="Start a new design" onPress={() => router.push('/builder')} />}>
      <Logo />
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
              {photoSource(d.photo) || d.fabric ? (
                <Image
                  source={{ uri: photoSource(d.photo) ?? `${config.apiUrl}/v1/catalog/image?f=photos/sm/${d.fabric!.id}.jpg` }}
                  style={s.thumbImg}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <Text style={s.thumbEmpty}>No photo</Text>
              )}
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
  flat: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.gold },
  flatPrice: { color: c.gold, fontSize: 26, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: space.lg, backgroundColor: c.stage, borderRadius: radius.md, paddingVertical: space.md },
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
  thumb: { width: 72, height: 96, backgroundColor: c.stage, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbImg: { width: 72, height: 96 },
  thumbEmpty: { fontSize: 11, color: c.muted },
  sample: { width: 240, height: 320, borderRadius: 8 },
  title: { fontSize: 16, fontWeight: '600', color: c.ink, marginBottom: 2 },
});
