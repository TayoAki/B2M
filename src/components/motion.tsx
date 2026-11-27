import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleProp, ViewStyle } from 'react-native';

export const NATIVE = Platform.OS !== 'web';

/** A stable Animated.Value. React Native's own hook is missing on web. */
export function useAnimatedValue(initial: number) {
  return useState(() => new Animated.Value(initial))[0];
}

/** Fades and slides its children in once, on mount. */
export function FadeInUp({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start();
  }, [v, delay]);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Returns a number that glides to `target` whenever it changes. */
export function useCountUp(target: number, duration = 600) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (from.current === target) return;
    const v = new Animated.Value(from.current);
    const id = v.addListener(({ value }) => setShown(Math.round(value)));
    Animated.timing(v, {
      toValue: target,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => {
      from.current = target;
      setShown(target);
    });
    return () => {
      v.removeListener(id);
      v.stopAnimation();
      from.current = target;
    };
  }, [target, duration]);
  return shown;
}

/** A 0..1 value that runs once on mount. */
export function useGrow(duration = 700, delay = 0) {
  const v = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [v, duration, delay]);
  return v;
}
