// The hidden web view that runs the pose engine inside the app. See pose-engine.tsx.
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { config } from '../lib/config';
import type { Detection } from '../lib/pose-measure';
import { bridge } from './pose-engine';

// react-native-webview's published props type resolves to never with this React Native's
// types, so the few props used here are typed directly.
type Handle = { injectJavaScript: (js: string) => void };
const WebView = RNWebView as unknown as React.ComponentType<{
  ref?: React.Ref<Handle>;
  source: { uri: string };
  originWhitelist: string[];
  javaScriptEnabled: boolean;
  onError: () => void;
  onMessage: (e: { nativeEvent: { data: string } }) => void;
}>;

export function PoseHost() {
  const ref = useRef<Handle>(null);
  useEffect(() => {
    bridge.ready = 'loading';
    bridge.send = (js) => ref.current?.injectJavaScript(js);
    return () => {
      bridge.send = null;
      bridge.ready = 'loading';
      for (const [id, w] of bridge.waiting) {
        clearTimeout(w.timer);
        w.reject(new Error('closed'));
        bridge.waiting.delete(id);
      }
    };
  }, []);
  const settle = (state: 'ready' | 'failed') => {
    bridge.ready = state;
    bridge.readyWaiters.splice(0).forEach((f) => f());
  };
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        ref={ref}
        source={{ uri: `${config.poseUrl}index.html` }}
        originWhitelist={['https://*']}
        javaScriptEnabled
        onError={() => settle('failed')}
        onMessage={(e) => {
          let m: { ready?: boolean; id?: number; ok?: boolean; result?: Detection; error?: string };
          try {
            m = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          if (m.ready !== undefined) return settle(m.ready ? 'ready' : 'failed');
          const w = m.id != null ? bridge.waiting.get(m.id) : undefined;
          if (!w) return;
          clearTimeout(w.timer);
          bridge.waiting.delete(m.id!);
          if (m.ok && m.result) w.resolve(m.result);
          else w.reject(new Error(m.error || 'pose engine error'));
        }}
      />
    </View>
  );
}
