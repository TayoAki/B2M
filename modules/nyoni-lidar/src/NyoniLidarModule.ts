import { NativeModule, requireOptionalNativeModule } from 'expo';

/** One camera frame, upright in portrait. Intrinsics are in the JPEG's pixels. */
export type LidarShot = {
  /** Base64 JPEG. */
  jpeg: string;
  width: number;
  height: number;
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  /** Base64 Float32 depth in metres, depthWidth × depthHeight, row by row. */
  depth?: string;
  depthWidth?: number;
  depthHeight?: number;
  /** Base64 UInt8 confidence per depth pixel: 0 low, 1 medium, 2 high. */
  confidence?: string;
};

declare class NyoniLidarModule extends NativeModule<Record<string, never>> {
  isSupported(): boolean;
  capture(options: { maxHeight: number; depth: boolean }): Promise<LidarShot>;
}

// Missing in Expo Go, on Android and in builds made before this module: then there's no LiDAR.
const native = requireOptionalNativeModule<NyoniLidarModule>('NyoniLidar');

export function lidarSupported(): boolean {
  try {
    return !!native?.isSupported();
  } catch {
    return false;
  }
}

export async function captureLidar(maxHeight: number, depth: boolean): Promise<LidarShot | null> {
  if (!native) return null;
  try {
    return await native.capture({ maxHeight, depth });
  } catch {
    return null;
  }
}
