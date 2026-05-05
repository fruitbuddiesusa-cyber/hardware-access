/**
 * HAL Index — Barrel exports for the Hardware Abstraction Layer
 */

export * from './types';
export { deviceManager } from './device-manager';
export { safetyEngine } from './safety-engine';
export { transportRouter } from './transport-router';
export { runFullScan, quickScan } from './auto-detector';
export {
  getAllPlugins,
  getPluginsByType,
  matchDevice,
  loadPlugin,
  loadPluginByType,
  createPluginInstance,
} from './plugin-registry';
