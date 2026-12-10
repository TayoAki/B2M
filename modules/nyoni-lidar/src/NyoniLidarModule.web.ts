// No LiDAR in a browser.
import type { LidarShot } from './NyoniLidarModule';

export type { LidarShot };
export const lidarSupported = () => false;
export const captureLidar = async (_maxHeight: number, _depth: boolean): Promise<LidarShot | null> => null;
