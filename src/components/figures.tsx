import React, { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, Pattern, Rect } from 'react-native-svg';
import type { SuitDesign } from '../lib/types';
import { c } from '../theme';

import { FRONT_BODY, HEAD, SIDE_ARM, SIDE_BODY } from './silhouette';

/** Dashed outline shown over the camera so people know where to stand. */
export function PoseOverlay({ pose, ok }: { pose: 'front' | 'side'; ok?: boolean }) {
  const p = {
    fill: 'rgba(255,255,255,0.10)',
    stroke: ok ? '#8FE0B0' : '#FFFFFF',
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
      <Ellipse {...HEAD} fill="#E9E2D4" stroke="#CFC6B4" strokeWidth={1.5} />
      <Path d={FRONT_BODY} fill="#E9E2D4" stroke="#CFC6B4" strokeWidth={1.5} />
      {tape('neck', 'M91 60q9 4 18 0')}
      {tape('shoulders', 'M62 76h76')}
      {tape('chest', 'M65 112q35 9 70 0')}
      {tape('waist', 'M69 160q31 7 62 0')}
      {tape('hips', 'M65 202q35 8 70 0')}
      {tape('sleeve', 'M55 80l-12 124')}
      {tape('inseam', 'M96 232l-10 144')}
    </Svg>
  );
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = ch(n >> 16);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const BUTTON = { dark: '#2A2420', light: '#D9CDB8', brass: '#B08D3C' };

/** Flat drawing of the suit that redraws as options change. */
export function SuitPreview({ d, height = 300 }: { d: SuitDesign; height?: number }) {
  const edge = shade(d.color, -0.14);
  const lapelFill = shade(d.color, 0.05);
  const line = shade(d.color, 0.22);
  const pid = `cloth${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const fill = d.pattern === 'solid' ? d.color : `url(#${pid})`;
  const btn = BUTTON[d.buttons];
  const dbl = d.closure === 'double';
  const top = dbl ? 122 : d.closure === 'three' ? 104 : d.closure === 'one' ? 128 : 116;

  const lapelL =
    d.lapel === 'notch'
      ? `M88 30L70 60l9 3-4 9 ${dbl ? 37 : 25} ${top - 72 + 0}z`
      : d.lapel === 'peak'
        ? `M88 30L72 56l-10-8 10 24 ${dbl ? 40 : 28} ${top - 72}z`
        : `M88 30Q62 66 ${dbl ? 112 : 100} ${top}Q84 70 88 30z`;
  const lapelR =
    d.lapel === 'notch'
      ? `M112 30l18 30-9 3 4 9-${dbl ? 13 : 25} ${top - 72}z`
      : d.lapel === 'peak'
        ? `M112 30l16 26 10-8-10 24-${dbl ? 16 : 28} ${top - 72}z`
        : `M112 30Q138 66 ${dbl ? 112 : 100} ${top}Q116 70 112 30z`;
  const vx = dbl ? 112 : 100;

  const singles = d.closure === 'one' ? [132] : d.closure === 'three' ? [108, 124, 140] : [120, 138];

  return (
    <Svg width={(height * 200) / 300} height={height} viewBox="0 0 200 300">
      <Defs>
        {d.pattern === 'pinstripe' && (
          <Pattern id={pid} width="7" height="7" patternUnits="userSpaceOnUse">
            <Rect width="7" height="7" fill={d.color} />
            <Line x1="3.5" y1="0" x2="3.5" y2="7" stroke={line} strokeWidth="0.6" />
          </Pattern>
        )}
        {d.pattern === 'windowpane' && (
          <Pattern id={pid} width="18" height="18" patternUnits="userSpaceOnUse">
            <Rect width="18" height="18" fill={d.color} />
            <Path d="M9 0v18M0 9h18" stroke={line} strokeWidth="0.6" />
          </Pattern>
        )}
      </Defs>

      {/* trousers */}
      <Path
        d={
          d.leg === 'slim'
            ? 'M58 184h84l-8 108h-22l-12-80-12 80H66z'
            : d.leg === 'tapered'
              ? 'M56 184h88l-7 108h-25l-12-80-12 80H63z'
              : 'M56 184h88l-3 108h-30l-11-80-11 80H59z'
        }
        fill={fill}
        stroke={edge}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      {d.front !== 'flat' && <Path d="M80 190l-2 34M120 190l2 34" stroke={edge} strokeWidth={1} />}
      {d.front === 'double' && <Path d="M72 190l-2 28M128 190l2 28" stroke={edge} strokeWidth={1} />}
      {d.hem === 'cuffed' && (
        <Path
          d={d.leg === 'straight' ? 'M59 283h30M111 283h30' : d.leg === 'tapered' ? 'M63 283h25M112 283h25' : 'M66 283h22M112 283h22'}
          stroke={edge}
          strokeWidth={1.4}
        />
      )}

      {/* sleeves */}
      <Path d="M50 42L33 58l-7 112 16 3 10-92z" fill={fill} stroke={edge} strokeWidth={1.2} strokeLinejoin="round" />
      <Path d="M150 42l17 16 7 112-16 3-10-92z" fill={fill} stroke={edge} strokeWidth={1.2} strokeLinejoin="round" />
      <Path d="M27 168l16 3M173 168l-16 3" stroke="#FFFFFF" strokeWidth={3} />

      {/* body */}
      <Path
        d="M50 42l38-12 12 10 12-10 38 12 2 40q-6 40-2 110H50q4-70-2-110z"
        fill={fill}
        stroke={edge}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      {/* shirt and tie */}
      <Path d={`M88 30L${vx} ${top}L112 30l-12 10z`} fill="#FFFFFF" />
      {d.vest && <Path d={`M91 58L${vx} ${top}L109 58l-9 22z`} fill={shade(d.color, -0.05)} stroke={edge} strokeWidth={0.8} />}
      <Path d={`M97 42h6l3 ${d.vest ? 34 : Math.min(60, top - 52)}-6 8-6-8z`} fill={c.ink} opacity={0.88} />
      <Path d="M88 30l12 10 12-10-4-4h-16z" fill="#FFFFFF" stroke="#D8D4CC" strokeWidth={0.8} />

      {/* lapels */}
      <Path d={lapelL} fill={lapelFill} stroke={edge} strokeWidth={1.1} strokeLinejoin="round" />
      <Path d={lapelR} fill={lapelFill} stroke={edge} strokeWidth={1.1} strokeLinejoin="round" />
      {/* front edge */}
      <Path d={`M${vx} ${top}Q${vx + 2} 160 ${dbl ? 116 : 102} 192`} stroke={edge} strokeWidth={1.2} fill="none" />

      {/* buttons */}
      {dbl ? (
        <G>
          {[130, 148, 166].map((y) => (
            <G key={y}>
              <Circle cx={88} cy={y} r={3} fill={btn} />
              <Circle cx={112} cy={y} r={3} fill={btn} />
            </G>
          ))}
        </G>
      ) : (
        singles.map((y) => <Circle key={y} cx={102} cy={y} r={3} fill={btn} />)
      )}

      {/* pockets */}
      <Path d="M118 84l16-2" stroke={edge} strokeWidth={1.4} />
      {d.pockets === 'flap' && (
        <G fill={lapelFill} stroke={edge} strokeWidth={1}>
          <Rect x={58} y={152} width={24} height={7} rx={1.5} />
          <Rect x={120} y={152} width={24} height={7} rx={1.5} />
        </G>
      )}
      {d.pockets === 'jetted' && <Path d="M58 154h24M120 154h24" stroke={edge} strokeWidth={1.6} />}
      {d.pockets === 'patch' && (
        <G fill="none" stroke={edge} strokeWidth={1.1}>
          <Rect x={57} y={150} width={25} height={26} rx={4} />
          <Rect x={120} y={150} width={25} height={26} rx={4} />
        </G>
      )}
    </Svg>
  );
}

export function TabIcon({ name, color }: { name: 'sizes' | 'build' | 'settings'; color: string }) {
  const p = { stroke: color, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      {name === 'sizes' && <Path {...p} d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4" />}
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
