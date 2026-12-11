import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cachedPhoto, renderKey, renderPhoto, seedPhoto } from '../lib/api';
import { config } from '../lib/config';
import { AllOptions, countChoices, EMBROIDERY, tidy, viaServer } from '../components/all-options';
import { FitChip, FitSheet, MadeForYouSheet, OptionTiles, PriceSummary, ReviewSection, TrimGrid } from '../components/builder-parts';
import { BUTTON_KINDS, BUTTONS, details, LININGS, THREADS, trimImage } from '../lib/trims';
import { Button, H2, Segmented, Small } from '../components/ui';
import { designSpec, designTitle, FABRICS, newDesign } from '../lib/designs';
import { KIND_LABEL, KINDS, loadFabrics, withFabric, type Fabric } from '../lib/fabrics';
import { choices, housePhoto, isHouseLook, lookPhoto, normalize } from '../lib/looks';
import { fmtLen, suitSize } from '../lib/sizing';
import { cancel as cancelReminder, remindFinishDesign } from '../lib/notifications';
import { dropPhoto, keepPhoto, photoSource } from '../lib/photos';
import { FulfilmentPicker } from '../components/fulfilment';
import { quoteFor } from '../lib/charges';
import { loadCatalog } from '../lib/shop';
import { clothExtra, DEPOSIT, deltaFor, money, plus, priceLines, priceOf, pricesConfirmed } from '../lib/pricing';
import { useStore } from '../lib/store';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS, type SuitDesign } from '../lib/types';
import { c, radius, space } from '../theme';

const STEPS = ['Cloth', 'Jacket', 'Trousers', 'Finish', 'Review'] as const;
type Shown = { key: string; uri: string };

type PhotoState = {
  shown: Shown | null;
  fresh: boolean;
  failed: boolean;
  houseCutOnly: boolean;
  retry: () => void;
  /** A look photo loading in the background; it replaces the shown one when it arrives. */
  pending?: string | null;
  onPendingLoad?: () => void;
  onPendingError?: () => void;
};

/**
 * Photo of a design in a factory fabric. Every allowed look has its own photo on the server
 * (made by hand, or made once by the image API the first time someone picks it). The current
 * photo stays up while the next one loads, a moment after the last change, so quick taps
 * through the options fetch one photo, not one each. If a look can't be had, the fabric's
 * house photo is shown and the choices are in the spec sheet.
 */
function useLookPhoto(d: SuitDesign): PhotoState {
  const target = d.fabric ? (isHouseLook(d) ? housePhoto(d) : lookPhoto(d)) : null;
  const house = housePhoto(d);
  const [shownUri, setShownUri] = useState<string | null>(house);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!target || target === shownUri || failed.includes(target)) return;
    // House photos exist already; a new look waits for the taps to settle first.
    const t = setTimeout(() => setPending(target), target === house ? 0 : 700);
    return () => clearTimeout(t);
  }, [target, shownUri, failed, attempt, house]);

  const isFailed = !!target && failed.includes(target);
  return {
    shown: isFailed && house ? { key: 'fabric', uri: house } : shownUri ? { key: shownUri, uri: shownUri } : null,
    fresh: !!target && shownUri === target,
    failed: isFailed,
    houseCutOnly: isFailed,
    retry: () => {
      setFailed((f) => f.filter((x) => x !== target));
      setAttempt((n) => n + 1);
    },
    pending: pending && pending === target ? pending : null,
    onPendingLoad: () => {
      if (pending) setShownUri(pending);
      setPending(null);
    },
    onPendingError: () => {
      if (pending) setFailed((f) => [...f, pending]);
      setPending(null);
    },
  };
}

/**
 * AI photo of an older design that has only a colour, not a factory fabric. It updates a
 * moment after the last change; looks already seen are cached.
 */
function useSuitPhoto(d: SuitDesign): PhotoState {
  const key = renderKey(d);
  const off = !!d.fabric;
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
    if (off || fresh || !config.apiUrl) return;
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
  }, [key, fresh, attempt, off]);

  return {
    shown,
    fresh,
    failed: failedKey === key,
    houseCutOnly: false,
    retry: () => {
      setFailedKey(null);
      setAttempt((n) => n + 1);
    },
  };
}

function SuitPhoto({ photo, height }: { photo: PhotoState; height: number }) {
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
          accessibilityLabel={photo.houseCutOnly ? 'Photo of the fabric in our house cut' : 'Photo of your suit'}
          style={{ height, width, borderRadius: 8, opacity: fresh || photo.houseCutOnly ? 1 : 0.45 }}
        />
      ) : (
        <View style={[s.photoBox, { height, width }]} />
      )}
      {photo.pending ? (
        <Image source={{ uri: photo.pending }} onLoad={photo.onPendingLoad} onError={photo.onPendingError} style={s.preload} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      ) : null}
      {!fresh && (
        <View style={s.photoStatus} pointerEvents={failed ? 'auto' : 'none'}>
          {photo.houseCutOnly ? (
            <Pressable accessibilityRole="button" onPress={retry} style={s.photoChip}>
              <Text style={s.photoChipText}>Shown in our house cut. Your choices are in the spec sheet</Text>
            </Pressable>
          ) : failed ? (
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

function MoreOptions({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: space.lg }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={s.more}>
        <Text style={s.moreText}>{title}</Text>
        <Text style={s.moreText}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open ? (
        <>
          <Small style={{ marginTop: 6 }}>Everything the factory can make. Leave any item on Factory standard and your tailor will set it.</Small>
          {children}
        </>
      ) : null}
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
  const { designs, saveDesign, deleteDesign, profile, units, notify, setBasics } = useStore();
  const { height: screenH } = useWindowDimensions();
  const [fitOpen, setFitOpen] = useState(false);
  // Stores for pickup: the same list the shop uses.
  const [stores, setStores] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    loadCatalog().then((cat) => live && cat && setStores(cat.locations.map((l) => l.name)));
    return () => {
      live = false;
    };
  }, []);
  const [agreeOpen, setAgreeOpen] = useState(false);
  const existing = useMemo(() => designs.find((x) => x.id === id), [designs, id]);
  const [d, setD] = useState<SuitDesign>(() => existing ?? newDesign());
  const [step, setStep] = useState(existing ? STEPS.length - 1 : 0);
  const set = <K extends keyof SuitDesign>(k: K, v: SuitDesign[K]) => setD((x) => normalize({ ...x, [k]: v }));
  const lookPhotoState = useLookPhoto(d);
  const aiPhotoState = useSuitPhoto(d);
  const photo = d.fabric ? lookPhotoState : aiPhotoState;
  const allowed = choices(d);
  const x = details(d);
  const [buttonKind, setButtonKind] = useState<string>(() => BUTTONS.find((b) => b.id === details(d).buttonId)?.kind ?? 'horn');
  const [saving, setSaving] = useState(false);
  const [fabrics, setFabrics] = useState<Fabric[] | null>(null);
  const [kind, setKind] = useState<string>(d.fabric?.kind ?? 'Solid');
  useEffect(() => {
    let live = true;
    loadFabrics().then((list) => {
      if (!live || !list) return;
      setFabrics(list);
      // A new design starts on the first fabric in stock, in its house cut.
      if (!existing) setD((x) => (x.fabric ? x : normalize(withFabric(x, list.find((f) => f.available) ?? list[0]))));
    });
    return () => {
      live = false;
    };
  }, [existing]);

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
    if (photo.shown && photo.shown.key !== d.photoKey && photo.shown.uri.startsWith('data:')) {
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
  const order = async (pay: 'full' | 'deposit') => {
    setAgreeOpen(false);
    await persist();
    router.replace({ pathname: '/fittings/book', params: { design: d.id, agreed: '1', pay } });
  };
  const lines = priceLines(d);
  const q = quoteFor(priceOf(d), d.fulfilment);
  const price = q.problem ? priceOf(d) : q.total;
  // The photo stays large on every step: about two fifths of the screen.
  const heroH = Math.round(Math.min(Math.max(screenH * 0.36, 230), 380));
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
        <SuitPhoto photo={photo} height={heroH} />
        {/* A note only when the photo isn't exactly the cut chosen. */}
        {!(photo.fresh && d.fabric) ? (
          <Small style={s.photoNote} numberOfLines={1}>
            {photo.houseCutOnly ? "This look's photo isn't ready yet." : 'AI photo. The spec sheet is what gets made.'}
          </Small>
        ) : null}
        <View style={[s.underPhoto, { bottom: photo.fresh && d.fabric ? 12 : 30 }]}>
          <FitChip profile={profile} onPress={() => setFitOpen(true)} />
          <View style={s.pricePill} accessibilityLabel={`${pricesConfirmed ? 'Price' : 'Estimated price'} ${money(price)}`}>
            <Text style={s.pricePillText}>
              {pricesConfirmed ? '' : 'Est. '}
              {money(price)} · all included
            </Text>
          </View>
        </View>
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
        {step === 0 && fabrics && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: space.lg }} style={{ marginHorizontal: -space.lg, paddingLeft: space.lg }}>
              {KINDS.filter((k) => fabrics.some((f) => f.kind === k)).map((k) => (
                <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: k === kind }} onPress={() => setKind(k)} style={[s.kind, k === kind && s.kindOn]}>
                  <Text style={[s.kindText, k === kind && { color: c.night }]}>{KIND_LABEL[k]}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={s.fabricGrid}>
              {fabrics
                .filter((f) => f.kind === kind)
                .map((f) => {
                  const on = d.fabric?.id === f.id;
                  return (
                    <Pressable
                      key={f.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`${f.name}${f.available ? '' : ', out of stock'}`}
                      accessibilityState={{ selected: on, disabled: !f.available }}
                      disabled={!f.available}
                      onPress={() => setD((x) => normalize(withFabric(x, f)))}
                      style={[s.fabric, !f.available && { opacity: 0.4 }]}>
                      <View style={[s.fabricImgWrap, on && s.fabricOn]}>
                        <Image source={{ uri: f.photoSmall }} style={s.fabricImg} resizeMode="cover" />
                        <Image source={{ uri: f.swatch }} style={s.fabricSwatch} />
                      </View>
                      <Text style={[s.fabricName, on && { color: c.ink, fontWeight: '700' }]} numberOfLines={2}>
                        {f.name.replace(/ (solid|texture|pinstripe|check|flannel|stretch & washable|tuxedo|velvet)$/i, '')}
                      </Text>
                      {!f.available ? <Text style={s.fabricOut}>Out of stock</Text> : clothExtra(f.kind) ? <Text style={s.fabricExtra}>{plus(clothExtra(f.kind))}</Text> : null}
                    </Pressable>
                  );
                })}
            </View>
            {d.fabric ? (
              <Small style={{ marginTop: space.sm }}>
                {d.fabric.name}: {d.fabric.cloth}. Factory cloth {d.fabric.code}.
              </Small>
            ) : null}
          </>
        )}
        {step === 0 && !fabrics && (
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
            <OptionTiles label="Front" group="closure" value={d.closure} onChange={(v) => set('closure', v)} delta={(v) => deltaFor(d, { closure: v })}
              options={([['two', '2 button'], ['one', '1 button'], ['three', '3 button'], ['double', 'Double-breasted']] as [SuitDesign['closure'], string][]).filter(([v]) => !d.fabric || allowed.closure.includes(v))} />
            <OptionTiles label="Lapel" group="lapel" value={d.lapel} onChange={(v) => set('lapel', v)}
              options={([['notch', 'Notch'], ['peak', 'Peak'], ['shawl', 'Shawl']] as [SuitDesign['lapel'], string][]).filter(([v]) => !d.fabric || allowed.lapel.includes(v))} />
            <OptionTiles label="Lapel width" group="lapelwidth" value={x.lapelWidth} onChange={(v) => set('lapelWidth', v)}
              options={[['slim', 'Slim 6.5 cm'], ['classic', 'Classic 8 cm'], ['wide', 'Wide 9.5 cm']]} />
            <OptionTiles label="Hip pockets" group="pockets" value={d.pockets} onChange={(v) => set('pockets', v)}
              options={([['flap', 'Flap'], ['jetted', 'Jetted'], ['patch', 'Patch']] as [SuitDesign['pockets'], string][]).filter(([v]) => !d.fabric || allowed.pockets.includes(v))} />
            <OptionTiles label="Ticket pocket" group="ticket" value={x.ticket} onChange={(v) => set('ticket', v)}
              options={[['none', 'None'], ['flap', 'With flap'], ['besom', 'Besom']]} />
            <OptionTiles label="Back vents" group="vents" value={d.vents} onChange={(v) => set('vents', v)}
              options={[['side', 'Side vents'], ['center', 'Centre vent'], ['none', 'No vent']]} />
            <MoreOptions title={`All jacket options (${countChoices('jacket')})`}>
              <AllOptions garment="jacket" design={d} onChange={(extras) => set('extras', extras)} />
            </MoreOptions>
          </>
        )}
        {step === 2 && (
          <>
            <OptionTiles label="Front" group="front" value={d.front} onChange={(v) => set('front', v)}
              options={[['flat', 'Flat front'], ['single', '1 pleat'], ['double', '2 pleats']]} />
            <Option label="Leg" value={d.leg} onChange={(v) => set('leg', v)}
              options={[['slim', 'Slim'], ['tapered', 'Tapered'], ['straight', 'Straight']]} />
            <Option label="Hem" value={d.hem} onChange={(v) => set('hem', v)}
              options={[['plain', 'Plain'], ['cuffed', 'Cuffed']]} />
            <OptionTiles label="Waistband" group="waistband" value={d.waistband} onChange={(v) => set('waistband', v)}
              options={[['loops', 'Belt loops'], ['adjusters', 'Side adjusters']]} />
            <MoreOptions title={`All trouser options (${countChoices('trousers')})`}>
              <AllOptions garment="trousers" design={d} onChange={(extras) => set('extras', extras)} />
            </MoreOptions>
          </>
        )}
        {step === 3 && (
          <>
            {allowed.vest.length > 1 || !d.fabric ? <Option label="Waistcoat" value={d.vest ? 'yes' : 'no'} onChange={(v) => set('vest', v === 'yes')}
              options={[['no', 'Two-piece'], ['yes', 'Three-piece']]} /> : null}
            {d.vest ? (
              <MoreOptions title={`Waistcoat options (${countChoices('waistcoat')})`}>
                <AllOptions garment="waistcoat" design={d} onChange={(extras) => set('extras', extras)} />
              </MoreOptions>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: space.lg }} style={{ marginHorizontal: -space.lg, paddingLeft: space.lg, marginTop: space.md }}>
              {BUTTON_KINDS.map(([k, name]) => (
                <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: k === buttonKind }} onPress={() => setButtonKind(k)} style={[s.kind, k === buttonKind && s.kindOn]}>
                  <Text style={[s.kindText, k === buttonKind && { color: c.night }]}>{name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TrimGrid label="Buttons" items={BUTTONS.filter((b) => b.kind === buttonKind)} value={x.buttonId} onChange={(id) => set('buttonId', id)} imageOf={trimImage} />
            <OptionTiles label="Sleeve buttons" group="sleeve" value={x.sleeveButtons} onChange={(v) => set('sleeveButtons', v)}
              options={[['three', '3'], ['four', '4'], ['five', '5']]} />
            <OptionTiles label="Cuffs" group="cuffs" value={x.cuffs} onChange={(v) => set('cuffs', v)}
              options={[['working', 'Working buttonholes'], ['decorative', 'Decorative']]} />
            <OptionTiles label="Sleeve buttons touching (kissing)" group="kissing" value={x.kissing ? 'yes' : 'no'} onChange={(v) => set('kissing', v === 'yes')}
              options={[['yes', 'Kissing'], ['no', 'Spaced']]} />
            <TrimGrid label="Buttonhole thread" items={THREADS} value={x.threadId} onChange={(id) => set('threadId', id)} shape="square" size={40} imageOf={trimImage} />
            <Option label="Lining" value={d.lining} onChange={(v) => set('lining', v)}
              options={[['full', 'Full'], ['half', 'Half'], ['unlined', 'Unlined']]} />
            {d.lining !== 'unlined' ? (
              <>
                <TrimGrid label="Lining colour" items={LININGS.filter((l) => l.kind === 'solid')} value={x.liningId} onChange={(id) => set('liningId', id)} shape="square" size={52} imageOf={trimImage} />
                <TrimGrid label="Patterned lining" items={LININGS.filter((l) => l.kind === 'pattern')} value={x.liningId} onChange={(id) => set('liningId', id)} shape="square" size={52} imageOf={trimImage} />
              </>
            ) : null}
            <Small style={[s.optLabel, { marginTop: space.md }]}>Monogram inside the jacket (optional, included)</Small>
            <TextInput
              accessibilityLabel="Monogram"
              value={d.monogram}
              onChangeText={(t) => set('monogram', t.toUpperCase().slice(0, 4))}
              placeholder="Up to 4 letters"
              placeholderTextColor={c.muted}
              autoCapitalize="characters"
              style={s.text}
            />
            {d.monogram.trim() ? (
              <>
                <TrimGrid label="Monogram position" items={EMBROIDERY.positions.map((p) => ({ id: String(p.id), name: tidy(p.name), image: p.image ?? '' }))} value={String(d.monogramPosition ?? EMBROIDERY.positions[0]?.id)} onChange={(id) => set('monogramPosition', Number(id))} shape="square" size={64} imageOf={(t) => viaServer(t.image) ?? ''} />
                <TrimGrid label="Monogram thread" items={EMBROIDERY.colors.map((p) => ({ id: String(p.id), name: `Colour ${p.name}`, image: p.image ?? '' }))} value={String(d.monogramColor ?? EMBROIDERY.colors[0]?.id)} onChange={(id) => set('monogramColor', Number(id))} shape="square" size={30} imageOf={(t) => viaServer(t.image) ?? ''} />
                <TrimGrid label="Monogram letters" items={EMBROIDERY.fonts.map((p) => ({ id: String(p.id), name: `Style ${p.name}`, image: p.image ?? '' }))} value={String(d.monogramFont ?? EMBROIDERY.fonts[0]?.id)} onChange={(id) => set('monogramFont', Number(id))} shape="square" size={56} imageOf={(t) => viaServer(t.image) ?? ''} />
              </>
            ) : null}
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
            <Small style={{ marginTop: space.sm }}>Check everything before you order. Tap Edit to change a part.</Small>
            {designSpec(d).map((g) => (
              <ReviewSection
                key={g.group}
                title={g.group}
                lines={[g.lines.join(' · ')]}
                extra={g.group === 'Cloth' && d.fabric ? clothExtra(d.fabric.kind) : g.group === 'Jacket' ? deltaFor({ ...d, closure: 'two' }, { closure: d.closure }) : 0}
                onEdit={() => setStep(({ Cloth: 0, Jacket: 1, Trousers: 2 } as Record<string, number>)[g.group] ?? 3)}
              />
            ))}
            <ReviewSection title="Cut to you" onEdit={() => setFitOpen(true)}>
              {size ? (
                <Text style={{ fontSize: 14, lineHeight: 20, color: c.body }}>
                  Jacket {size.jacketLabel} · Trousers {size.trouserLabel} · {profile.fit} fit. Made to your own measurements
                  {profile.source === 'scan' ? ' from your scan' : profile.source === 'manual' ? ' as you entered them' : ''}.
                </Text>
              ) : (
                <Text accessibilityRole="link" style={{ fontSize: 14, color: c.chalk, fontWeight: '600' }} onPress={() => router.push('/basics')}>
                  Scan to add your measurements
                </Text>
              )}
            </ReviewSection>
            <Small style={[s.optLabel, { marginTop: space.md }]}>How you’ll get it</Small>
            <FulfilmentPicker value={d.fulfilment} onChange={(f) => set('fulfilment', f)} stores={stores} />
            <PriceSummary lines={lines} confirmed={pricesConfirmed} quote={q} />
            <Small style={{ marginTop: space.md }}>
              Ordering books a bespoke appointment at a Nyoni store. Your tailor gets this design, its photo and your measurements before you arrive.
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
            <Button kind="secondary" label="Share" onPress={share} style={{ flex: 0.8 }} />
            <Button kind="secondary" label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} style={{ flex: 0.8 }} />
            <Button label={q.problem ? 'Order' : `Order · ${money(price)}`} onPress={() => setAgreeOpen(true)} disabled={saving || !!q.problem} style={{ flex: 1.8 }} />
          </>
        ) : (
          <>
            {step > 0 ? <Button kind="secondary" label="Back" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            <Button label={`Next: ${STEPS[step + 1]}`} onPress={() => setStep(step + 1)} style={{ flex: 1.8 }} />
          </>
        )}
      </View>
      <FitSheet open={fitOpen} onClose={() => setFitOpen(false)} profile={profile} units={units} onFit={(fit) => setBasics({ heightCm: profile.heightCm, weightKg: profile.weightKg, fit })} />
      <MadeForYouSheet open={agreeOpen} onClose={() => setAgreeOpen(false)} onAgree={order} total={money(price)} deposit={money(DEPOSIT)} balance={money(Math.max(0, price - DEPOSIT))} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, height: 44 },
  close: { minWidth: 60, minHeight: 44, justifyContent: 'center' },
  preview: { alignItems: 'center', paddingTop: space.sm, paddingBottom: 6, backgroundColor: c.stage },
  preload: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  more: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  moreText: { fontSize: 15, fontWeight: '700', color: c.ink },
  underPhoto: { position: 'absolute', left: 0, right: 0, bottom: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap', paddingHorizontal: space.md },
  pricePill: { minHeight: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.gold, justifyContent: 'center', marginTop: 6 },
  pricePillText: { color: c.night, fontSize: 13, fontWeight: '700' },
  fabricExtra: { fontSize: 11, color: c.chalk, fontWeight: '700' },
  photoNote: { fontSize: 11, lineHeight: 15, marginTop: 6, paddingHorizontal: space.lg, textAlign: 'center' },
  photoBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.stage, borderRadius: 8, padding: space.md },
  photoStatus: { position: 'absolute', left: 0, right: 0, top: 8, alignItems: 'center' },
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
  kind: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, justifyContent: 'center' },
  kindOn: { backgroundColor: c.gold, borderColor: c.gold },
  kindText: { fontSize: 14, fontWeight: '600', color: c.ink },
  fabricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: space.md },
  fabric: { width: '31%' },
  fabricImgWrap: { aspectRatio: 2 / 3, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: c.stage, borderWidth: 2, borderColor: 'transparent' },
  fabricOn: { borderColor: c.ink },
  fabricImg: { width: '100%', height: '100%' },
  fabricSwatch: { position: 'absolute', right: 6, bottom: 6, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.paper },
  fabricName: { fontSize: 12, lineHeight: 16, color: c.body, marginTop: 4 },
  fabricOut: { fontSize: 11, color: c.warn },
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
