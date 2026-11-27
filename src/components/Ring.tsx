import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

export type Segment = { value: number; color: string };

/** Donut. With one segment it is a progress ring; with several it is a breakdown. */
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
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {total > 0
          ? segments.map((s, i) => {
              const frac = Math.max(0, Math.min(1, s.value / total));
              const len = frac * c;
              const el = (
                <Circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={s.color}
                  strokeWidth={stroke}
                  fill="none"
                  strokeLinecap={segments.length === 1 ? 'round' : 'butt'}
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </Svg>
      {children}
    </View>
  );
}
