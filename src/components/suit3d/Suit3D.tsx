import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import React, { useEffect, useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';
import * as THREE from 'three';
import type { SuitDesign } from '../../lib/types';
import { buildStage, buildSuit } from './model';

/** Real-time 3D suit. Drag sideways to turn it. */
export function Suit3D({ d, width, height }: { d: SuitDesign; width: number; height: number }) {
  const design = useRef(d);
  const built = useRef<string>('');
  const yaw = useRef({ value: -0.35, target: -0.35, touched: 0 });
  const frame = useRef<number | null>(null);

  useEffect(() => {
    design.current = d;
  }, [d]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  const pan = useMemo(
    () =>
      // The handlers only run on touch events, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          yaw.current.touched = yaw.current.target;
        },
        onPanResponderMove: (_, g) => {
          yaw.current.target = yaw.current.touched + g.dx * 0.012;
        },
      }),
    [],
  );

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    // On native there is no DOM canvas, so three gets a stand-in with the few fields it reads.
    const canvas =
      (gl as unknown as { canvas?: HTMLCanvasElement }).canvas ??
      ({ width: w, height: h, style: {}, addEventListener() {}, removeEventListener() {}, clientWidth: w, clientHeight: h } as unknown as HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGLRenderingContext, antialias: true, alpha: true });
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const { scene, camera } = buildStage();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    let suit: ReturnType<typeof buildSuit> | null = null;

    const tick = () => {
      const key = JSON.stringify(design.current);
      if (key !== built.current) {
        if (suit) {
          scene.remove(suit.group);
          suit.dispose();
        }
        suit = buildSuit(design.current);
        scene.add(suit.group);
        built.current = key;
      }
      const y = yaw.current;
      y.value += (y.target - y.value) * 0.15;
      if (suit) suit.group.rotation.y = y.value;
      renderer.render(scene, camera);
      gl.endFrameEXP?.();
      frame.current = requestAnimationFrame(tick);
    };
    tick();
  };

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityLabel="3D preview of your suit. Drag sideways to turn it."
      style={{ width, height }}>
      <GLView style={{ width, height }} onContextCreate={onContextCreate} msaaSamples={4} />
    </View>
  );
}
