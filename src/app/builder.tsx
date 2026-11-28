import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cachedPhoto, renderKey, renderPhoto, seedPhoto } from '../lib/api';
import { config } from '../lib/config';
import { Button, H2, Segmented, Small } from '../components/ui';
import { designSpec, designTitle, FABRICS, newDesign } from '../lib/designs';
import { fmtLen, suitSize } from '../lib/sizing';
import { cancel as cancelReminder, remindFinishDesign } from '../lib/notifications';
import { dropPhoto, keepPhoto, photoSource } from '../lib/photos';
import { useStore } from '../lib/store';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS, type SuitDesign } from '../lib/types';
import { c, radius, space } from '../theme';

const STEPS = ['Cloth', 'Jacket', 'Trousers', 'Finish', 'Summary'] as const;
type Shown = { key: string; uri: string };

/**
 * The AI photo of the design. It updates by itself a moment after the last change, so
 * quick taps through the options make one photo, not one each. Looks already seen are
 * cached, so going back to one is instant.
 */
function useSuitPhoto(d: SuitDesign) {
  const key = renderKey(d);
  const [shown, setShown] = useState<Shown | null>(() => {
    const saved = photoSource(d.photo);
    if (saved && d.photoKey) {
      seedPhoto(d.photoKey, saved);
      return { key: d.photoKey, uri: saved };
    }
    return null;
  });
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fresh = shown?.key === key;

  useEffect(() => {
    if (fresh || !config.apiUrl) return;
    let live = true;
    const hit = cachedPhoto(d);
    const t = setTimeout(async () => {
      const uri = hit ?? (await renderPhoto(d));
      if (!live) return;
      if (uri) {
        setShown({ key, uri });
        setFailedKey(null);
      } else setFailedKey(key);
    }, hit ? 0 : 1600);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // The key captures every option that changes how the suit looks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fresh, attempt]);

  return {
    shown,
    fresh,
    failed: failedKey === key,
    retry: () => {
      setFailedKey(null);
      setAttempt((n) => n + 1);
    },
  };
}

function SuitPhoto({ photo, height }: { photo: ReturnType<typeof useSuitPhoto>; height: number }) {
  const { shown, fresh, failed, retry } = photo;
  const width = Math.round(height * 0.75);
  if (!config.apiUrl) {
    return (
      <View style={[s.photoBox, { height, width: width + 60 }]}>
        <Small style={{ textAlign: 'center' }}>Suit photos need the {config.appName} service, which is not set up in this build.</Small>
      </View>
    );
  }
  return (
    <View style={{ height, width, alignItems: 'center', justifyContent: 'center' }}>
      {shown ? (
        <Image
          source={{ uri: shown.uri }}
          accessibilityLabel="AI-generated photo of your suit"
          style={{ height, width, borderRadius: 8, opacity: fresh ? 1 : 0.45 }}
        />
      ) : (
        <View style={[s.photoBox, { height, width }]} />
      )}
      {!fresh && (
        <View style={s.photoStatus} pointerEvents={failed ? 'auto' : 'none'}>
          {failed ? (
            <Pressable accessibilityRole="button" onPress={retry} style={s.photoChip}>
              <Text style={s.photoChipText}>Photo didn&apos;t update. Tap to retry</Text>
            </Pressable>
          ) : (
            <View style={s.photoChip}>
              <ActivityIndicator size="small" color={c.paper} />
              <Text style={s.photoChipText}>{shown ? 'Updating photo…' : 'Making your suit photo…'}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function Option<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ marginTop: space.md }}>
      <Small style={s.optLabel}>{label}</Small>
      <Segmented value={value} onChange={onChange} options={options.map(([v, l]) => ({ value: v, label: l }))} />
    </View>
  );
}

export default function Builder() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { designs, saveDesign, deleteDesign, profile, units, notify } = useStore();
  const existing = useMemo(() => designs.find((x) => x.id === id), [designs, id]);
  const [d, setD] = useState<SuitDesign>(() => existing ?? newDesign());
  const [step, setStep] = useState(existing ? STEPS.length - 1 : 0);
  const set = <K extends keyof SuitDesign>(k: K, v: SuitDesign[K]) => setD((x) => ({ ...x, [k]: v }));
  const photo = useSuitPhoto(d);
  const [saving, setSaving] = useState(false);

  const size = profile.measurements ? suitSize(profile.measurements, profile.heightCm, profile.fit) : null;
  const last = step === STEPS.length - 1;

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/build'));
  // Closing an unsaved new design sets a gentle reminder for tomorrow, if reminders are on.
  const close = () => {
    if (!existing && notify.reminders && JSON.stringify({ ...d, id: '', updatedAt: 0 }) !== JSON.stringify({ ...newDesign(), id: '', updatedAt: 0 })) remindFinishDesign();
    leave();
  };
  // Saves the design with its newest photo; leaving is up to the caller.
  const persist = async () => {
    setSaving(true);
    let { photo: ref, photoKey } = d;
    // Keep the newest photo with the design, replacing the old file if the look changed.
    if (photo.shown && photo.shown.key !== d.photoKey) {
      const kept = await keepPhoto(d.id, photo.shown.uri);
      if (kept) {
        dropPhoto(d.photo);
        ref = kept;
        photoKey = photo.shown.key;
      }
    }
    saveDesign({ ...d, photo: ref, photoKey, updatedAt: Date.now() });
    cancelReminder('finish-design');
    setSaving(false);
  };
  const save = async () => {
    await persist();
    leave();
  };
  // Order it: book a bespoke appointment at a store with this design attached.
  const order = async () => {
    await persist();
    router.replace({ pathname: '/fittings/book', params: { design: d.id } });
  };
  const remove = () => {
    const go = () => {
      deleteDesign(d.id);
      leave();
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Delete this design?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: go },
    ]);
  };
  const share = () => {
    const m = profile.measurements;
    const lines = [
      `Suit order: ${designTitle(d)}`,
      ...designSpec(d).flatMap((g) => ['', g.group.toUpperCase(), ...g.lines.map((l) => `- ${l}`)]),
      ...(size && m
        ? [
            '',
            'SIZE',
            `- Jacket ${size.jacketLabel}, trousers ${size.trouserWaist}W ${size.trouserInseam}L, ${profile.fit} fit`,
            ...MEASUREMENT_KEYS.map((k) => `- ${MEASUREMENT_LABELS[k]}: ${fmtLen(m[k], units)}`),
          ]
        : []),
      '',
      `Made with ${config.appName}`,
    ];
    Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  return (
    <View style={[s.root, { paddingTop: Platform.OS === 'ios' ? space.md : insets.top + space.sm }]}>
      <View style={s.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10} style={s.close}>
          <Text style={{ fontSize: 16, color: c.body }}>Close</Text>
        </Pressable>
        <H2>{existing ? 'Your design' : 'Build a suit'}</H2>
        <View style={s.close} />
      </View>

      <View style={s.preview}>
        <SuitPhoto photo={photo} height={last ? 210 : 270} />
        <Small style={s.photoNote}>AI photo. Small details can differ from your choices; the spec sheet is what gets made.</Small>
      </View>

      <View style={s.steps} accessibilityRole="tablist">
        {STEPS.map((name, i) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === step }}
            onPress={() => setStep(i)}
            style={[s.step, i === step && s.stepOn]}>
            <Text style={[s.stepText, i === step && { color: c.ink }]}>{name}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {step === 0 && (
          <>
            <Small style={s.optLabel}>Colour</Small>
            <View style={s.swatches}>
              {FABRICS.map((f) => {
                const on = f.color === d.color;
                return (
                  <Pressable
                    key={f.color}
                    accessibilityRole="radio"
                    accessibilityLabel={f.name}
                    accessibilityState={{ selected: on }}
                    onPress={() => set('color', f.color)}
                    style={s.swatchWrap}>
                    <View style={[s.swatch, { backgroundColor: f.color }, on && s.swatchOn]} />
                    <Text style={[s.swatchName, on && { color: c.ink, fontWeight: '600' }]}>{f.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Option label="Pattern" value={d.pattern} onChange={(v) => set('pattern', v)}
              options={[['solid', 'Solid'], ['pinstripe', 'Pinstripe'], ['windowpane', 'Check']]} />
            <Option label="Cloth" value={d.cloth} onChange={(v) => set('cloth', v)}
              options={[['wool', 'Wool'], ['flannel', 'Flannel'], ['linen', 'Wool-linen']]} />
            <Small style={{ marginTop: space.sm }}>
              {d.cloth === 'wool' ? 'Wears year-round. The safe first suit.' : d.cloth === 'flannel' ? 'Soft and warm, for autumn and winter.' : 'Light and breathable, for summer and warm weddings.'}
            </Small>
          </>
        )}
        {step === 1 && (
          <>
            <Option label="Front" value={d.closure} onChange={(v) => set('closure', v)}
              options={[['one', '1 button'], ['two', '2 button'], ['three', '3 button'], ['double', 'Double']]} />
            <Option label="Lapel" value={d.lapel} onChange={(v) => set('lapel', v)}
              options={[['notch', 'Notch'], ['peak', 'Peak'], ['shawl', 'Shawl']]} />
            <Option label="Pockets" value={d.pockets} onChange={(v) => set('pockets', v)}
              options={[['flap', 'Flap'], ['jetted', 'Jetted'], ['patch', 'Patch']]} />
            <Option label="Back vents" value={d.vents} onChange={(v) => set('vents', v)}
              options={[['center', 'Centre'], ['side', 'Side'], ['none', 'None']]} />
          </>
        )}
        {step === 2 && (
          <>
            <Option label="Front" value={d.front} onChange={(v) => set('front', v)}
              options={[['flat', 'Flat'], ['single', '1 pleat'], ['double', '2 pleats']]} />
            <Option label="Leg" value={d.leg} onChange={(v) => set('leg', v)}
              options={[['slim', 'Slim'], ['tapered', 'Tapered'], ['straight', 'Straight']]} />
            <Option label="Hem" value={d.hem} onChange={(v) => set('hem', v)}
              options={[['plain', 'Plain'], ['cuffed', 'Cuffed']]} />
            <Option label="Waistband" value={d.waistband} onChange={(v) => set('waistband', v)}
              options={[['loops', 'Belt loops'], ['adjusters', 'Side adjusters']]} />
          </>
        )}
        {step === 3 && (
          <>
            <Option label="Waistcoat" value={d.vest ? 'yes' : 'no'} onChange={(v) => set('vest', v === 'yes')}
              options={[['no', 'Two-piece'], ['yes', 'Three-piece']]} />
            <Option label="Lining" value={d.lining} onChange={(v) => set('lining', v)}
              options={[['full', 'Full'], ['half', 'Half'], ['unlined', 'Unlined']]} />
            <Option label="Buttons" value={d.buttons} onChange={(v) => set('buttons', v)}
              options={[['dark', 'Dark horn'], ['light', 'Light horn'], ['brass', 'Brass']]} />
            <Small style={[s.optLabel, { marginTop: space.md }]}>Monogram inside the jacket (optional)</Small>
            <TextInput
              accessibilityLabel="Monogram"
              value={d.monogram}
              onChangeText={(t) => set('monogram', t.toUpperCase().slice(0, 4))}
              placeholder="Up to 4 letters"
              placeholderTextColor={c.muted}
              autoCapitalize="characters"
              style={s.text}
            />
          </>
        )}
        {last && (
          <>
            <TextInput
              accessibilityLabel="Design name"
              value={d.name}
              onChangeText={(t) => set('name', t.slice(0, 40))}
              placeholder={designTitle({ ...d, name: '' })}
              placeholderTextColor={c.muted}
              style={[s.text, { fontSize: 18, fontWeight: '600' }]}
            />
            {designSpec(d).map((g) => (
              <View key={g.group} style={s.spec}>
                <Small style={{ width: 84 }}>{g.group}</Small>
                <Text style={s.specText}>{g.lines.join(' · ')}</Text>
              </View>
            ))}
            <View style={s.spec}>
              <Small style={{ width: 84 }}>Size</Small>
              {size ? (
                <Text style={s.specText}>
                  Jacket {size.jacketLabel} · Trousers {size.trouserLabel} · {profile.fit} fit
                </Text>
              ) : (
                <Text accessibilityRole="link" style={[s.specText, { color: c.chalk }]} onPress={() => router.push('/basics')}>
                  Scan to add your sizes
                </Text>
              )}
            </View>
            <Small style={{ marginTop: space.md }}>
              Order this suit to book a bespoke appointment at a Nyoni store: your tailor gets this
              design, its photo and your sizes before you arrive. Or share the sheet with any tailor.
            </Small>
            {existing ? (
              <Button kind="danger" label="Delete design" onPress={remove} style={{ marginTop: space.md }} />
            ) : null}
          </>
        )}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        {last ? (
          <>
            <Button kind="secondary" label="Share" onPress={share} style={{ flex: 1 }} />
            <Button kind="secondary" label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} style={{ flex: 1 }} />
            <Button label="Order this suit" onPress={order} disabled={saving} style={{ flex: 1.6 }} />
          </>
        ) : (
          <>
            {step > 0 ? <Button kind="secondary" label="Back" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            <Button label={`Next: ${STEPS[step + 1]}`} onPress={() => setStep(step + 1)} style={{ flex: 1.6 }} />
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, height: 44 },
  close: { minWidth: 60, minHeight: 44, justifyContent: 'center' },
  preview: { alignItems: 'center', paddingTop: space.sm, paddingBottom: 6, backgroundColor: c.stage },
  photoNote: { fontSize: 11, lineHeight: 15, marginTop: 6, paddingHorizontal: space.lg, textAlign: 'center' },
  photoBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3DCCD', borderRadius: 8, padding: space.md },
  photoStatus: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  photoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(11,11,12,0.78)',
  },
  photoChipText: { color: '#F4F0E8', fontSize: 13, fontWeight: '600' },
  steps: { flexDirection: 'row', paddingHorizontal: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  step: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  stepOn: { borderBottomColor: c.ink },
  stepText: { fontSize: 13, fontWeight: '600', color: c.muted },
  body: { paddingHorizontal: space.lg, paddingVertical: space.md, paddingBottom: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  optLabel: { marginBottom: 6, fontWeight: '600', color: c.body },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  swatchWrap: { width: '25%', alignItems: 'center', gap: 4 },
  swatch: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, borderColor: c.paper },
  swatchOn: { borderColor: c.paper, outlineWidth: 2, outlineColor: c.ink, outlineStyle: 'solid' } as object,
  swatchName: { fontSize: 12, color: c.muted },
  text: {
    backgroundColor: c.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: space.md,
    minHeight: 50,
    fontSize: 16,
    color: c.ink,
  },
  spec: { flexDirection: 'row', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  specText: { flex: 1, fontSize: 15, lineHeight: 21, color: c.ink },
  footer: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
  },
});
