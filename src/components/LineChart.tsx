import React, { useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors } from '../theme';

/** A small filled line chart; the line takes its colour from whether the period ended up or down. */
export function LineChart({ points, height = 120 }: { points: number[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  if (points.length < 2) return <View style={{ height }} onLayout={onLayout} />;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || Math.max(1, Math.abs(max) * 0.02);
  const pad = 6;
  const xy = points.map((v, i) => [
    (i / (points.length - 1)) * width,
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;
  const up = points[points.length - 1] >= points[0];
  const stroke = up ? colors.lime : colors.coralBright;
  return (
    <View style={{ height }} onLayout={onLayout} accessibilityLabel={up ? 'Chart going up' : 'Chart going down'}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
              <Stop offset="1" stopColor={stroke} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill="url(#fill)" />
          <Path d={line} stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}
