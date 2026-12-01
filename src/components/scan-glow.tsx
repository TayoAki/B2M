// The glowing body on the "Reading your measurements" screen: the gold figure on a soft
// light, dotted orbit rings that pulse, and a ring on the floor.
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

const figure = require('../../assets/pose-guide.webp');
const RATIO = 568 / 1300;

export function ScanGlow({ height = 380 }: { height?: number }) {
  const width = height * 0.78;
  const figH = height * 0.8;
  const [pulse] = useState(() => new Animated.Value(0));
  const [sweep] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const b = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [pulse, sweep]);
  const rings = [0.12, 0.3, 0.47, 0.82];
  return (
    <View style={{ width, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow-light" cx="50%" cy="48%" r="50%">
            <Stop offset="0" stopColor="#E9D29B" stopOpacity="0.32" />
            <Stop offset="0.6" stopColor="#C9A96A" stopOpacity="0.08" />
            <Stop offset="1" stopColor="#C9A96A" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height * 0.48} rx={width / 2} ry={height / 2} fill="url(#glow-light)" />
        {/* floor ring */}
        <Ellipse cx={width / 2} cy={height * 0.93} rx={width * 0.44} ry={height * 0.055} stroke="#E9D29B" strokeWidth={2.5} fill="rgba(201,169,106,0.10)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] }) }]}>
        <Svg width={width} height={height}>
          {rings.map((r) => (
            <Ellipse key={r} cx={width / 2} cy={height * r} rx={width * 0.4} ry={height * 0.03} stroke="#E9D29B" strokeWidth={1.6} strokeDasharray="1 6" strokeLinecap="round" fill="none" />
          ))}
        </Svg>
      </Animated.View>
      <Image source={figure} style={{ position: 'absolute', height: figH, width: figH * RATIO, left: (width - figH * RATIO) / 2, top: height * 0.07 }} resizeMode="contain" />
      <Animated.View
        style={[s.sweep, { width: width * 0.8, left: width * 0.1, transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [height * 0.08, height * 0.86] }) }] }]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  sweep: { position: 'absolute', top: 0, height: 2, backgroundColor: '#F3E2B3', opacity: 0.7, shadowColor: '#E9D29B', shadowOpacity: 1, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
});
