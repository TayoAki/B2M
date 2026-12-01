import React from 'react';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { c } from '../theme';

import { FRONT_BODY, HEAD, SIDE_ARM, SIDE_BODY } from './silhouette';

/** Dashed outline shown over the camera so people know where to stand. */
export function PoseOverlay({ pose, ok }: { pose: 'front' | 'side'; ok?: boolean }) {
  const p = {
    fill: 'rgba(233,210,155,0.12)',
    stroke: ok ? '#F3E2B3' : '#E9D29B',
    strokeWidth: 1.8,
    strokeDasharray: '6 4',
  };
  return (
    <Svg width="100%" height="100%" viewBox="0 0 200 400" preserveAspectRatio="xMidYMid meet">
      <Ellipse {...HEAD} {...p} />
      <Path d={pose === 'front' ? FRONT_BODY : SIDE_BODY} {...p} />
      {pose === 'side' && <Path d={SIDE_ARM} {...p} fill="none" />}
    </Svg>
  );
}

/** Body outline with tape lines at the places we measure. */
export function BodyFigure({ height = 260, highlight }: { height?: number; highlight?: string }) {
  const tape = (key: string, d: string) => (
    <Path
      key={key}
      d={d}
      stroke={c.chalk}
      strokeWidth={highlight === key ? 3.5 : 1.8}
      opacity={highlight && highlight !== key ? 0.35 : 1}
      fill="none"
      strokeLinecap="round"
    />
  );
  return (
    <Svg width={height / 2} height={height} viewBox="0 0 200 400">
      <Ellipse {...HEAD} fill="rgba(201,169,106,0.14)" stroke="#C9A96A" strokeWidth={1.5} />
      <Path d={FRONT_BODY} fill="rgba(201,169,106,0.14)" stroke="#C9A96A" strokeWidth={1.5} />
      {tape('neck', 'M91 60q9 4 18 0')}
      {tape('shoulders', 'M62 76h76')}
      {tape('chest', 'M65 112q35 9 70 0')}
      {tape('waist', 'M69 160q31 7 62 0')}
      {tape('hips', 'M65 202q35 8 70 0')}
      {tape('sleeve', 'M56 82L24 204')}
      {tape('inseam', 'M96 232l-10 144')}
    </Svg>
  );
}

export function TabIcon({ name, color }: { name: 'sizes' | 'shop' | 'build' | 'settings'; color: string }) {
  const p = { stroke: color, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      {name === 'sizes' && <Path {...p} d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4" />}
      {name === 'shop' && <Path {...p} d="M5 8h14l-1.2 12H6.2zM9 8V6.5a3 3 0 016 0V8" />}
      {name === 'build' && <Path {...p} d="M8 3L4 6v15h16V6l-4-3-4 4zM12 7v14M8 3l2 7M16 3l-2 7" />}
      {name === 'settings' && (
        <G>
          <Circle {...p} cx={12} cy={12} r={3} />
          <Path {...p} d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
        </G>
      )}
    </Svg>
  );
}
