// "All factory options": every style item the factory offers for a garment, grouped the way the
// factory groups them. Each item starts on the factory's standard; a choice is saved by its
// factory id in design.extras and goes into the factory order as it is.
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import all from '../../server/catalog/factory-options.json';
import { config } from '../lib/config';
import type { SuitDesign } from '../lib/types';
import { c, radius, space } from '../theme';
import { Small } from './ui';

type Choice = { id: number; name: string; image: string | null };
type Item = { id: number; name: string; choices: Choice[] };
type Group = { id: number; name: string; items: Item[] };
export type Garment = 'jacket' | 'trousers' | 'waistcoat';

const DATA = all as unknown as { garments: Record<Garment, { groups: Group[] }>; covered: Record<Garment, number[]>; embroidery: { positions: Choice[]; colors: Choice[]; fonts: Choice[] } };

/** Factory pictures come through our server, which keeps a copy. */
export const viaServer = (u: string | null) => (u ? `${config.apiUrl}/v1/catalog/remote?u=${encodeURIComponent(u)}` : null);

export const EMBROIDERY = DATA.embroidery;

/** Every factory item not already on the builder's main screens. */
export function groupsFor(g: Garment): Group[] {
  const covered = new Set(DATA.covered[g] ?? []);
  return (DATA.garments[g]?.groups ?? [])
    .map((grp) => ({ ...grp, items: grp.items.filter((i) => !covered.has(i.id)) }))
    .filter((grp) => grp.items.length);
}

export const countChoices = (g: Garment) => groupsFor(g).reduce((n, grp) => n + grp.items.length, 0);

export function AllOptions({ garment, design, onChange }: { garment: Garment; design: SuitDesign; onChange: (extras: SuitDesign['extras']) => void }) {
  const groups = groupsFor(garment);
  const chosen = design.extras?.[garment] ?? {};
  const [openGroup, setOpenGroup] = useState<number | null>(null);
  const set = (itemId: number, choiceId: number | null) => {
    const next = { ...chosen };
    if (choiceId == null) delete next[itemId];
    else next[itemId] = choiceId;
    onChange({ ...design.extras, [garment]: next });
  };
  return (
    <View style={{ marginTop: space.sm }}>
      {groups.map((grp) => {
        const changed = grp.items.filter((i) => chosen[i.id] != null).length;
        const open = openGroup === grp.id;
        return (
          <View key={grp.id} style={s.group}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenGroup(open ? null : grp.id)} style={s.groupHead}>
              <Text style={s.groupName}>{tidy(grp.name)}</Text>
              <Text style={s.groupMeta}>{changed ? `${changed} changed` : 'Standard'} {open ? '▴' : '▾'}</Text>
            </Pressable>
            {open
              ? grp.items.map((item) => (
                  <View key={item.id} style={{ marginTop: space.sm }}>
                    <Small style={s.itemName}>{tidy(item.name)}</Small>
                    <View style={s.tiles}>
                      <Tile label="Factory standard" on={chosen[item.id] == null} onPress={() => set(item.id, null)} />
                      {item.choices.map((ch) => (
                        <Tile key={ch.id} label={tidy(ch.name)} image={viaServer(ch.image)} on={chosen[item.id] === ch.id} onPress={() => set(item.id, ch.id)} />
                      ))}
                    </View>
                  </View>
                ))
              : null}
          </View>
        );
      })}
    </View>
  );
}

function Tile({ label, image, on, onPress }: { label: string; image?: string | null; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={onPress} style={s.tile}>
      <View style={[s.tileImg, on && s.tileOn]}>
        {image ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : <Text style={s.std}>{label === 'Factory standard' ? 'STD' : label.slice(0, 10)}</Text>}
      </View>
      <Text style={[s.tileText, on && { color: c.ink, fontWeight: '700' }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Factory names come as typed in the factory system ("Handamade", "Sweat  pads"). */
export const tidy = (t: string) =>
  t
    .replace(/\s+/g, ' ')
    .replace(/Handamade/gi, 'Handmade')
    .replace(/dimond/gi, 'diamond')
    .replace(/Neapolian/gi, 'Neapolitan')
    .replace(/^\w/, (ch) => ch.toUpperCase())
    .trim();

const s = StyleSheet.create({
  group: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingVertical: 10 },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 36 },
  groupName: { fontSize: 15, fontWeight: '600', color: c.ink, flex: 1 },
  groupMeta: { fontSize: 13, color: c.muted },
  itemName: { fontWeight: '600', color: c.body, marginBottom: 6 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '23%' },
  tileImg: { aspectRatio: 1, borderRadius: radius.sm, backgroundColor: '#fff', borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 4 },
  tileOn: { borderColor: c.ink, borderWidth: 2, padding: 3 },
  std: { fontSize: 12, fontWeight: '700', color: c.muted, textAlign: 'center' },
  tileText: { fontSize: 11, lineHeight: 14, color: c.body, marginTop: 3, textAlign: 'center' },
});
