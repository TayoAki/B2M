import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { colors, radius, space } from '../theme';
import { Mascot } from './Mascot';
import Animated, { FadeInDown, FadeInLeft, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { Money } from './ui';

/**
 * What Leftover does, one swipe each. Optional: Get started sits under every slide, so nobody has
 * to page through them. The pictures are built from the app's own pieces with example numbers.
 */
export function WelcomeSlides() {
  // Each slide is as wide as the space it has (the whole phone, or the column on a desktop).
  const screen = useWindowDimensions().width;
  const [measured, setMeasured] = useState(0);
  const width = measured || screen;
  const [page, setPage] = useState(0);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)));

  const slides = [
    {
      key: 'number',
      title: 'One number.\nEvery day.',
      body: 'Meet Nia. You always know what you can spend today and still make it to payday.',
      art: (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.badge}>
            <Text style={styles.badgeText}>Left today</Text>
            <Money cents={4250} currency="$" size={56} color={colors.onLime} />
          </Animated.View>
          <View style={{ marginLeft: space.sm, marginBottom: -6 }}>
            <Mascot size={150} mood="wave" onPress={() => {}} />
          </View>
        </View>
      ),
    },
    {
      key: 'log',
      title: 'Log it in\nthree seconds.',
      body: 'Tap the amount, or just say it. Nia picks the category from what you said before.',
      art: (
        <View style={{ gap: space.sm, width: '100%' }}>
          <Animated.View entering={FadeInRight.duration(350)} style={[styles.bubble, styles.mine]}>
            <Ionicons name="mic" size={16} color={colors.onLime} />
            <Text style={[styles.bubbleText, { color: colors.onLime }]}>Spent twelve fifty on lunch</Text>
          </Animated.View>
          <Animated.View entering={FadeInLeft.delay(700).duration(350)} style={[styles.bubble, styles.theirs]}>
            <Ionicons name="checkmark-circle" size={18} color={colors.lime} />
            <Text style={styles.bubbleText}>Logged $12.50 for Lunch under Eating out.</Text>
          </Animated.View>
        </View>
      ),
    },
    {
      key: 'bank',
      title: 'Catch what\nyou forgot.',
      body: 'Connect your bank through Plaid. Missed purchases show up, bills get checked off. Read only: Leftover can never move money.',
      art: (
        <View style={[styles.panel, { gap: 10 }]}>
          {[
            ['cafe', 'Coffee shop', '$5.40', 'Matched to your latte'],
            ['receipt', 'Rent', '$1,100', 'Paid on the 1st'],
            ['cart', 'Grocery store', '$48.20', 'Add to Groceries?'],
          ].map(([icon, name, amt, note], k) => (
            <Animated.View key={name} entering={FadeInDown.delay(150 + k * 220).duration(300)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={styles.dot}>
                <Ionicons name={icon as 'cafe'} size={16} color={colors.onLime} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{name}</Text>
                <Text style={styles.rowNote}>{note}</Text>
              </View>
              <Text style={styles.rowName}>{amt}</Text>
            </Animated.View>
          ))}
        </View>
      ),
    },
    {
      key: 'ask',
      title: 'Ask before\nyou buy.',
      body: 'Ask Nia if something fits, or ask Claude or ChatGPT about your budget once you sign in.',
      art: (
        <View style={{ gap: space.sm, width: '100%' }}>
          <Animated.View entering={FadeInRight.duration(350)} style={[styles.bubble, styles.mine]}>
            <Text style={[styles.bubbleText, { color: colors.onLime }]}>Can I afford $60 shoes?</Text>
          </Animated.View>
          <Animated.View entering={FadeInLeft.delay(700).duration(350)} style={[styles.bubble, styles.theirs]}>
            <Text style={styles.bubbleText}>{"It fits this paycheck, but it is more than today's $42.50. Your daily number would drop to about $38 for the next 6 days."}</Text>
          </Animated.View>
        </View>
      ),
    },
  ];

  return (
    <View testID="welcome-slides" style={{ flex: 1 }} onLayout={(e) => setMeasured(Math.round(e.nativeEvent.layout.width))}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onEnd}
        scrollEventThrottle={32}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}
      >
        {slides.map((s, i) => (
          <View key={s.key} testID={`welcome-slide-${i}`} style={[styles.slide, { width }]}>
            {/* Re-mounted when its page comes into view, so its animation plays each time. */}
            <View key={page === i ? 'on' : 'off'} style={styles.art}>
              {page === i ? s.art : null}
            </View>
            <Text style={styles.title}>{s.title}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${slides.length}`}>
        {slides.map((s, i) => (
          <View key={s.key} style={[styles.pip, i === page && styles.pipOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slide: { padding: space.lg, justifyContent: 'center' },
  art: { minHeight: 190, justifyContent: 'flex-end', marginBottom: space.xl },
  title: {
    color: colors.onStrong,
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1.2,
    lineHeight: 43,
  },
  body: {
    color: colors.onStrong,
    opacity: 0.75,
    fontSize: 17,
    lineHeight: 25,
    marginTop: space.md,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    transform: [{ rotate: '-3deg' }],
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.onLime,
  },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.lg,
    maxWidth: '88%',
  },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.lime,
    borderBottomRightRadius: 6,
  },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderBottomLeftRadius: 6,
  },
  bubbleText: {
    color: colors.onStrong,
    fontSize: 16,
    fontWeight: '600',
    flexShrink: 1,
    lineHeight: 22,
  },
  panel: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.lg,
    padding: space.md,
    width: '100%',
  },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: { color: colors.onStrong, fontSize: 15, fontWeight: '700' },
  rowNote: { color: colors.onStrong, opacity: 0.65, fontSize: 13 },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: space.sm,
  },
  pip: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.onStrong,
    opacity: 0.3,
  },
  pipOn: { width: 20, opacity: 1, backgroundColor: colors.lime },
});
