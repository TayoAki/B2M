import { requireNativeView } from 'expo';
import * as React from 'react';
import type { NyoniLidarViewProps } from './NyoniLidar.types';

// Only looked up when shown, so builds without the module (and Expo Go) don't fail on import.
let NativeView: React.ComponentType<NyoniLidarViewProps> | null = null;

/** The back camera's live picture while the LiDAR session runs. */
export default function NyoniLidarView(props: NyoniLidarViewProps) {
  NativeView ??= requireNativeView('NyoniLidar');
  return <NativeView {...props} />;
}
