import React, { useEffect } from 'react';
import { useAnimatedValue } from './motion';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type Segment = { value: number; color: string };

/** Donut. With one segment it is an animated progress ring; with several it is a breakdown. */
export function Ring({
  size,
  stroke,
  track,
  segments,
  total,
  children,
}: {
  size: number;
  stroke: number;
  track: string;
  segments: Segment[];
  total: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const single = segments.length === 1;
  const frac = single && total > 0 ? Math.max(0, Math.min(1, segments[0].value / total)) : 0;
  const progress = useAnimatedValue(0);
  const sweep = useAnimatedValue(0);

  useEffect(() => {
    Animated.timing(progress, {
      toValue: frac,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, frac]);
  useEffect(() => {
    Animated.timing(sweep, { toValue: 1, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [sweep]);

  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {single ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={segments[0].color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })}
            opacity={frac > 0 ? 1 : 0}
          />
        ) : total > 0 ? (
          segments.map((s, i) => {
            const len = Math.max(0, Math.min(1, s.value / total)) * c;
            const el = (
              <Circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                stroke={s.color}
                strokeWidth={stroke}
                fill="none"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })
        ) : null}
        {/* A track-coloured cover that sweeps away to reveal the breakdown. */}
        {!single && total > 0 ? (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={track}
            strokeWidth={stroke + 1}
            fill="none"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={sweep.interpolate({ inputRange: [0, 1], outputRange: [0, -c] })}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}
