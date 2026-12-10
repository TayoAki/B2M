// LiDAR depth capture for the body scan (iPhone and iPad Pro, in the app). Elsewhere it
// reports itself unsupported and the regular photo scan is used.
export { captureLidar, lidarSupported, type LidarShot } from './src/NyoniLidarModule';
export { default as NyoniLidarView } from './src/NyoniLidarView';
export * from './src/NyoniLidar.types';
