import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Button, Display, H2, Small } from '../../components/ui';
import { designSpec, designTitle } from '../../lib/designs';
import { bespokeService, bookFitting, fittingTime, loadFittingOptions, loadFittings, loadSlots, slotsByDay, type DesignSheet, type Fitting, type FittingOptions, type Slot } from '../../lib/fittings';
import { photoForUpload, photoSource } from '../../lib/photos';
import { quoteFor } from '../../lib/charges';
import { DEPOSIT, money, priceOf, pricesConfirmed } from '../../lib/pricing';
import { config } from '../../lib/config';
import { fmtLen, suitSize } from '../../lib/sizing';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS } from '../../lib/types';
import { askPermission, notificationsSupported, permission } from '../../lib/notifications';
import { formatPrice } from '../../lib/shop';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function BookFitting() {
  const insets = useSafeAreaInsets();
  const { installId, account, contact, setContact, preferredStore, notify, setNotify, designs, profile, units } = useStore();
  // Opened from the suit builder: book the bespoke appointment with this design attached.
  const { design: designId, agreed, pay } = useLocalSearchParams<{ design?: string; agreed?: string; pay?: string }>();
  const design = designs.find((d) => d.id === designId) ?? null;
  const [options, setOptions] = useState<FittingOptions | null>(null);
  const [failed, setFailed] = useState(false);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsFailed, setSlotsFailed] = useState(false);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [details, setDetails] = useState({ ...contact, email: account?.email || contact.email });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Fitting | null>(null);
  const [reminders, setReminders] = useState<'ask' | 'on' | 'off'>('ask');

  useEffect(() => {
    let live = true;
    loadFittingOptions().then((o) => {
      if (!live) return;
      setOptions(o);
      setFailed(!o);
      if (designId) setServiceId((cur) => cur ?? bespokeService(o)?.id ?? null);
    });
    return () => {
      live = false;
    };
  }, [designId]);

  const service = options?.services.find((x) => x.id === serviceId) ?? null;
  const stores = useMemo(() => (service ? options!.stores.filter((l) => service.stores.includes(l.id)) : []), [service, options]);
  const store = stores.find((l) => l.id === storeId) ?? stores.find((l) => l.id === preferredStore) ?? (stores.length === 1 ? stores[0] : null);

  useEffect(() => {
    if (!service || !store) return;
    let live = true;
    loadSlots(service.id, store.id).then((r) => {
      if (!live) return;
      setSlots(r);
      setSlotsFailed(!r);
    });
    return () => {
      live = false;
    };
  }, [service, store]);

  const days = useMemo(() => (slots ? slotsByDay(slots, store?.timezone) : []), [slots, store]);
  const day = days.find((d) => d.key === dayKey) ?? days[0] ?? null;

  const pickService = (id: string) => {
    setServiceId(id);
    setSlots(null);
    setSlot(null);
    setDayKey(null);
    setError(null);
  };
  const pickStore = (id: string) => {
    setStoreId(id);
    setSlots(null);
    setSlot(null);
    setDayKey(null);
    setError(null);
  };

  const designQuote = design ? quoteFor(priceOf(design), design.fulfilment) : null;
  // Paying for the whole suit now (chosen in the builder); the server works out the same total.
  const payFull = !!design && pay === 'full' && !!designQuote && !designQuote.problem;
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.email.trim());
  const ready = !!service && !!store && !!slot && details.givenName.trim().length > 0 && emailOk;

  const sheet = async (): Promise<DesignSheet | null> => {
    if (!design) return null;
    const m = profile.measurements;
    const size = m ? suitSize(m, profile.heightCm, profile.fit) : null;
    return {
      title: designTitle(design),
      spec: designSpec(design),
      sizes: size ? [`Jacket ${size.jacketLabel} (EU ${size.eu})`, `Trousers ${size.trouserWaist}W ${size.trouserInseam}L`, `Shirt ${size.shirtNeck}" neck, ${size.shirtSleeve}" sleeve`, `${profile.fit} fit`] : [],
      measurements: m ? MEASUREMENT_KEYS.map((k) => [MEASUREMENT_LABELS[k], fmtLen(m[k], units)] as [string, string]) : [],
      source: profile.source === 'scan' ? 'photo scan' : profile.source === 'manual' ? 'entered by the customer' : profile.source === 'estimate' ? 'estimate from height and weight' : null,
      photo: await photoForUpload(design.photo),
      fabricId: design.fabric?.id ?? null,
    };
  };

  const payDeposit = async (url: string | null, bookingId: string) => {
    if (!url) return;
    await WebBrowser.openBrowserAsync(url).catch(() => {});
    // Back from Square: see whether the deposit went through.
    const list = await loadFittings(installId);
    const now = list?.find((f) => f.id === bookingId);
    if (now) setBooked(now);
  };

  const book = async () => {
    if (!service || !store || !slot) return;
    setBusy(true);
    setError(null);
    setContact({ givenName: details.givenName.trim(), familyName: details.familyName.trim(), email: account ? contact.email : details.email.trim(), phone: details.phone.trim() });
    const r = await bookFitting({
      installId,
      serviceId: service.id,
      locationId: store.id,
      startAt: slot.startAt,
      teamMemberId: slot.teamMemberId,
      givenName: details.givenName.trim(),
      familyName: details.familyName.trim(),
      email: details.email.trim(),
      phone: details.phone.trim(),
      note: [agreed === '1' && design ? 'Customer accepted in the app that the suit is made to order and cannot be returned.' : '', note.trim()].filter(Boolean).join(' ').slice(0, 400),
      design: await sheet(),
      fulfilment: design?.fulfilment ?? null,
      payment: payFull ? 'full' : undefined,
      factory: design
        ? {
            design,
            profile: {
              heightCm: profile.heightCm,
              weightKg: profile.weightKg,
              fit: profile.fit,
              source: profile.source,
              measurements: profile.measurements,
              lengths: profile.lengths ?? null,
              posture: profile.posture ?? null,
              observations: profile.observations,
            },
          }
        : undefined,
    });
    setBusy(false);
    if (r.ok) {
      setBooked(r.fitting);
      if (notificationsSupported && (await permission()) === 'granted' && notify.orders) setReminders('on');
      if (r.checkoutUrl) await payDeposit(r.checkoutUrl, r.fitting.id);
      return;
    }
    if (r.reason === 'slot_taken') {
      setError('Someone just took that time. Pick another one.');
      setSlot(null);
      loadSlots(service.id, store.id).then((x) => x && setSlots(x));
    } else if (r.reason === 'book_online' && (r.bookingSite || store.bookingSite)) {
      setError('This store takes bookings on its booking page. Opening it now.');
      WebBrowser.openBrowserAsync((r.bookingSite || store.bookingSite)!).catch(() => {});
    } else if (r.reason === 'need_contact') setError('Add your first name and email so the store can confirm.');
    else setError('The booking did not go through. Check your connection and try again.');
  };

  const turnOnReminders = async () => {
    if ((await permission()) === 'granted' || (await askPermission())) {
      setNotify({ ...notify, orders: true });
      setReminders('on');
    } else setReminders('off');
  };

  if (booked) {
    const t = fittingTime(booked.startAt, booked.store?.timezone);
    return (
      <View style={[s.root, s.center, { paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
        <View style={s.done}>
          <Text style={s.tick}>✓</Text>
          <Display style={{ textAlign: 'center' }}>You&apos;re booked</Display>
          <Body style={{ textAlign: 'center' }}>
            {booked.serviceName}
            {'\n'}
            {t.both}
            {booked.store ? `\n${booked.store.name}${booked.store.address ? `, ${booked.store.address}` : ''}` : ''}
            {booked.staffName ? `\nWith ${booked.staffName}` : ''}
          </Body>
          {booked.deposit && !booked.deposit.paid ? (
            <View style={[s.deposit, { alignSelf: 'stretch' }]}>
              <Body style={{ fontSize: 15, lineHeight: 21 }}>
                {booked.deposit.full
                  ? `Pay ${formatPrice(booked.deposit.amount)} for your suit within the hour to hold this time. If it isn't paid, the time is released for someone else.`
                  : `Pay the ${formatPrice(booked.deposit.amount)} deposit within the hour to hold this time. If it isn't paid, the time is released for someone else.`}
              </Body>
              <Button label={booked.deposit.full ? `Pay ${formatPrice(booked.deposit.amount)}` : `Pay ${formatPrice(booked.deposit.amount)} deposit`} onPress={() => payDeposit(booked.deposit!.payUrl, booked.id)} />
            </View>
          ) : booked.deposit?.paid ? (
            <Small style={{ textAlign: 'center', color: c.good }}>
              {booked.deposit.full ? 'Paid in full. Cancel 24 hours or more ahead and it’s all refunded.' : 'Deposit paid. Cancel 24 hours or more ahead and it’s refunded.'}
            </Small>
          ) : null}
          {booked.designTitle ? <Small style={{ textAlign: 'center' }}>Your tailor gets &ldquo;{booked.designTitle}&rdquo;, with its photo, every choice and your sizes.</Small> : null}
          <Small style={{ textAlign: 'center' }}>Square emails your confirmation. Wear the shoes you plan to wear with the suit.</Small>
          {notificationsSupported && reminders === 'ask' ? (
            <Button label="Remind me before" onPress={turnOnReminders} style={{ alignSelf: 'stretch' }} />
          ) : reminders === 'on' ? (
            <Small style={{ textAlign: 'center', color: c.good }}>We&apos;ll remind you the day before and two hours before.</Small>
          ) : null}
          <Button kind="secondary" label="See my fittings" onPress={() => router.replace('/fittings')} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={[s.root, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Display>{design ? 'Order your suit' : 'Book a fitting'}</Display>
        {design ? (
          <View style={s.designCard}>
            <View style={s.designThumb}>
              {photoSource(design.photo) || design.fabric ? (
                <Image source={{ uri: photoSource(design.photo) ?? `${config.apiUrl}/v1/catalog/image?f=photos/sm/${design.fabric!.id}.jpg` }} style={{ width: '100%', height: '100%' }} />
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.optionName}>{designTitle(design)}</Text>
              <Text style={s.designPrice}>
                {pricesConfirmed ? '' : 'Est. '}
                {money(designQuote && !designQuote.problem ? designQuote.total : priceOf(design))}
              </Text>
              <Small>
                {designQuote && !designQuote.problem
                  ? `${money(designQuote.subtotal)} suit, ${designQuote.shippingLabel.toLowerCase()}${designQuote.shipping ? ` ${money(designQuote.shipping)}` : ''}, tax ${money(designQuote.tax)}. `
                  : ''}
                Book a bespoke appointment. A Nyoni tailor measures you and goes through this design with you, cloth in hand.
              </Small>
            </View>
          </View>
        ) : null}
        {!options && !failed && <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />}
        {failed && <Body>Booking isn&apos;t available right now. Check your connection and try again, or call your store.</Body>}
        {options && !options.enabled && <Body>Online booking is closed right now. Please call your nearest store.</Body>}

        {options?.enabled && (
          <>
            {design && !bespokeService(options) ? <Body>Bespoke appointments aren&apos;t open for online booking right now. Call your nearest store.</Body> : null}
            {!design && <H2 style={s.head}>What for</H2>}
            {!design && options.services.map((x) => {
              const on = x.id === serviceId;
              return (
                <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => pickService(x.id)} style={[s.option, on && s.optionOn]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                    <Text style={s.optionName}>{x.name}</Text>
                    <Small>
                      {x.minutes} min{x.price ? ` · ${formatPrice(x.price)}${x.deposit ? ' deposit' : ''}` : ''}
                    </Small>
                  </View>
                  {x.description ? <Small numberOfLines={on ? undefined : 2}>{x.description}</Small> : null}
                </Pressable>
              );
            })}

            {service && (
              <>
                <H2 style={s.head}>Where</H2>
                {stores.map((l) => {
                  const on = l.id === store?.id;
                  return (
                    <Pressable key={l.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => pickStore(l.id)} style={[s.option, on && s.optionOn]}>
                      <Text style={s.optionName}>{l.name}</Text>
                      {l.address ? <Small>{l.address}</Small> : null}
                    </Pressable>
                  );
                })}
              </>
            )}

            {service && store && (
              <>
                <H2 style={s.head}>When</H2>
                {!slots && !slotsFailed && <ActivityIndicator color={c.ink} />}
                {slotsFailed && <Small>We couldn&apos;t load times. Go back and try again.</Small>}
                {slots && !slots.length && <Body>No open times in the next two weeks. Try another store, or call {store.name}.</Body>}
                {days.length > 0 && (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: space.lg }} style={{ marginRight: -space.lg }}>
                      {days.map((d) => {
                        const on = d.key === day?.key;
                        return (
                          <Pressable key={d.key} accessibilityRole="radio" accessibilityLabel={d.label} accessibilityState={{ selected: on }} onPress={() => (setDayKey(d.key), setSlot(null))} style={[s.day, on && s.dayOn]}>
                            <Text style={[s.dayWeek, on && { color: c.gold }]}>{d.weekday}</Text>
                            <Text style={[s.dayNum, on && { color: c.night }]}>{d.date}</Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    <View style={s.times}>
                      {day?.slots.map((sl) => {
                        const on = sl.startAt === slot?.startAt;
                        return (
                          <Pressable key={sl.startAt} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => (setSlot(sl), setError(null))} style={[s.time, on && s.timeOn]}>
                            <Text style={[s.timeText, on && { color: c.night }]}>{fittingTime(sl.startAt, store.timezone).time}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Small>Times are in the store&apos;s local time.</Small>
                  </>
                )}
              </>
            )}

            {slot && (
              <>
                <H2 style={s.head}>Your details</H2>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <TextInput style={[s.input, s.half]} placeholder="First name" placeholderTextColor={c.muted} accessibilityLabel="First name" value={details.givenName} onChangeText={(t) => setDetails({ ...details, givenName: t })} autoComplete="given-name" textContentType="givenName" />
                  <TextInput style={[s.input, s.half]} placeholder="Last name" placeholderTextColor={c.muted} accessibilityLabel="Last name" value={details.familyName} onChangeText={(t) => setDetails({ ...details, familyName: t })} autoComplete="family-name" textContentType="familyName" />
                </View>
                <TextInput
                  style={[s.input, account && { opacity: 0.6 }]}
                  editable={!account}
                  placeholder="Email"
                  placeholderTextColor={c.muted}
                  accessibilityLabel="Email"
                  value={details.email}
                  onChangeText={(t) => setDetails({ ...details, email: t })}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                />
                <TextInput style={s.input} placeholder="Phone (optional)" placeholderTextColor={c.muted} accessibilityLabel="Phone, optional" value={details.phone} onChangeText={(t) => setDetails({ ...details, phone: t })} autoComplete="tel" keyboardType="phone-pad" textContentType="telephoneNumber" />
                <TextInput style={[s.input, { minHeight: 80, paddingTop: 14, textAlignVertical: 'top' }]} placeholder="Anything we should know? A wedding date, the look you want…" placeholderTextColor={c.muted} accessibilityLabel="Note for the store" value={note} onChangeText={setNote} multiline maxLength={400} />
                {payFull && designQuote ? (
                  <View style={s.deposit}>
                    <Body style={{ fontSize: 15, lineHeight: 21 }}>
                      You pay {formatPrice(designQuote.total)} for your suit ({designQuote.shipping ? 'tax and shipping' : 'tax'} included) on Square&apos;s secure page next. Cancel 24 hours or more before the appointment and it&apos;s all refunded automatically; later than that, the {formatPrice(DEPOSIT)} deposit is kept and the rest refunded.
                    </Body>
                  </View>
                ) : service?.deposit && service.price ? (
                  <View style={s.deposit}>
                    <Body style={{ fontSize: 15, lineHeight: 21 }}>
                      A {formatPrice(service.price)} deposit holds this time. You pay it on Square&apos;s secure page next. Cancel 24 hours or more ahead and it&apos;s refunded automatically; later than that, it&apos;s kept.
                    </Body>
                  </View>
                ) : service?.price ? (
                  <Small>{formatPrice(service.price)}, paid in store at your appointment.</Small>
                ) : null}
                <Small>Your name, email and phone go to Nyoni Couture&apos;s booking system (Square) so the store can confirm and reach you.</Small>
                {options.cancellationPolicy ? <Small>{options.cancellationPolicy}</Small> : null}
              </>
            )}
          </>
        )}
      </ScrollView>
      {slot && store ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          {error ? <Small style={{ color: c.warn, textAlign: 'center' }}>{error}</Small> : null}
          <Button
            label={busy ? 'Booking…' : payFull && designQuote ? `Book and pay ${formatPrice(designQuote.total)}` : service?.deposit && service.price ? `Book and pay ${formatPrice(service.price)} deposit` : `Book ${fittingTime(slot.startAt, store.timezone).both}`}
            onPress={book}
            disabled={!ready || busy}
          />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  head: { marginTop: space.md },
  option: { backgroundColor: c.card, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, padding: 14, gap: 4 },
  optionOn: { borderColor: c.ink, borderWidth: 2, padding: 13 },
  optionName: { fontSize: 16, fontWeight: '600', color: c.ink, flexShrink: 1 },
  day: { width: 58, height: 70, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: c.gold, borderColor: c.gold },
  dayWeek: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  dayNum: { fontSize: 22, fontWeight: '700', color: c.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  time: { minWidth: 92, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  timeOn: { backgroundColor: c.gold, borderColor: c.gold },
  timeText: { fontSize: 15, fontWeight: '600', color: c.ink },
  input: { backgroundColor: c.card, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, paddingHorizontal: space.md, minHeight: 54, fontSize: 17, color: c.ink },
  half: { flex: 1, minWidth: 0, width: '100%' },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.paper, width: '100%', maxWidth: 560, alignSelf: 'center' },
  deposit: { backgroundColor: c.warnBg, borderRadius: radius.md, padding: space.md, gap: space.sm, marginTop: space.md },
  designCard: { flexDirection: 'row', gap: space.md, backgroundColor: c.card, borderRadius: radius.md, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, marginTop: space.sm },
  designPrice: { fontSize: 15, fontWeight: '700', color: c.ink },
  designThumb: { width: 72, height: 96, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: c.stage },
  done: { width: '100%', maxWidth: 420, alignItems: 'center', gap: space.md },
  tick: { fontSize: 34, color: c.ink, backgroundColor: c.gold, width: 64, height: 64, borderRadius: 32, textAlign: 'center', lineHeight: 64, overflow: 'hidden' },
});
