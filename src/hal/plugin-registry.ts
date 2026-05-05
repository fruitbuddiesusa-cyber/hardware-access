/**
 * Plugin Loader — Static imports for all plugins
 * Dynamic imports with '@/hal/plugins/...' don't work with Next.js bundling
 * so we use static imports here and provide a lookup function
 */

import type { HardwarePlugin } from './types';
import { UnitreeHumanoidPlugin } from './plugins/humanoid-unitree';
import { HumanoidROS2Plugin } from './plugins/humanoid-ros2';
import { ArduPilotDronePlugin } from './plugins/drone-ardupilot';
import { OctoPrintPlugin } from './plugins/printer-octoprint';
import { GPhoto2Plugin } from './plugins/camera-gphoto2';
import { PhoneADBPlugin } from './plugins/phone-adb';
import { HomeAssistantPlugin } from './plugins/iot-homeassistant';
import { RoboticArmPlugin } from './plugins/arm-generic';
import { CncGrblPlugin } from './plugins/cnc-grbl';
import { LaserRuidaPlugin } from './plugins/laser-ruida';
import { AgvGenericPlugin } from './plugins/agv-generic';
import { SensorPlugin } from './plugins/sensor-generic';

// Plugin class map by device type
const PLUGIN_MAP: Record<string, new () => HardwarePlugin> = {
  humanoid: UnitreeHumanoidPlugin,
  drone: ArduPilotDronePlugin,
  printer_3d: OctoPrintPlugin,
  camera: GPhoto2Plugin,
  phone: PhoneADBPlugin,
  iot: HomeAssistantPlugin,
  arm: RoboticArmPlugin,
  cnc: CncGrblPlugin,
  laser: LaserRuidaPlugin,
  agv: AgvGenericPlugin,
  sensor: SensorPlugin,
};

// Alternative plugin for humanoid (ROS2 variant)
const PLUGIN_ALT_MAP: Record<string, new () => HardwarePlugin> = {
  humanoid: HumanoidROS2Plugin,
};

// Plugin metadata for registry
export interface PluginInfo {
  name: string;
  deviceType: string;
  className: string;
  pluginClass: new () => HardwarePlugin;
  priority: number;
  detectRules: {
    protocol?: string;
    usbVendorId?: string;
    networkPort?: number;
  };
}

const PLUGIN_REGISTRY: PluginInfo[] = [
  {
    name: 'humanoid-unitree-g1',
    deviceType: 'humanoid',
    className: 'UnitreeHumanoidPlugin',
    pluginClass: UnitreeHumanoidPlugin,
    priority: 10,
    detectRules: { protocol: 'unitree_sdk2', usbVendorId: '0x2833' },
  },
  {
    name: 'humanoid-ros2',
    deviceType: 'humanoid',
    className: 'HumanoidROS2Plugin',
    pluginClass: HumanoidROS2Plugin,
    priority: 11,
    detectRules: { protocol: 'ros2' },
  },
  {
    name: 'drone-ardupilot',
    deviceType: 'drone',
    className: 'ArduPilotDronePlugin',
    pluginClass: ArduPilotDronePlugin,
    priority: 20,
    detectRules: { protocol: 'mavlink' },
  },
  {
    name: 'printer-octoprint',
    deviceType: 'printer_3d',
    className: 'OctoPrintPlugin',
    pluginClass: OctoPrintPlugin,
    priority: 30,
    detectRules: { protocol: 'octoprint', networkPort: 5000 },
  },
  {
    name: 'camera-gphoto2',
    deviceType: 'camera',
    className: 'GPhoto2Plugin',
    pluginClass: GPhoto2Plugin,
    priority: 40,
    detectRules: { protocol: 'gphoto2' },
  },
  {
    name: 'phone-adb',
    deviceType: 'phone',
    className: 'PhoneADBPlugin',
    pluginClass: PhoneADBPlugin,
    priority: 50,
    detectRules: { protocol: 'adb' },
  },
  {
    name: 'iot-homeassistant',
    deviceType: 'iot',
    className: 'HomeAssistantPlugin',
    pluginClass: HomeAssistantPlugin,
    priority: 60,
    detectRules: { protocol: 'homeassistant', networkPort: 8123 },
  },
  {
    name: 'arm-generic',
    deviceType: 'arm',
    className: 'RoboticArmPlugin',
    pluginClass: RoboticArmPlugin,
    priority: 70,
    detectRules: { protocol: 'ros2' },
  },
  {
    name: 'cnc-grbl',
    deviceType: 'cnc',
    className: 'CncGrblPlugin',
    pluginClass: CncGrblPlugin,
    priority: 80,
    detectRules: { protocol: 'grbl' },
  },
  {
    name: 'laser-ruida',
    deviceType: 'laser',
    className: 'LaserRuidaPlugin',
    pluginClass: LaserRuidaPlugin,
    priority: 90,
    detectRules: { protocol: 'ruida' },
  },
  {
    name: 'agv-generic',
    deviceType: 'agv',
    className: 'AgvGenericPlugin',
    pluginClass: AgvGenericPlugin,
    priority: 100,
    detectRules: { protocol: 'ros2' },
  },
  {
    name: 'sensor-generic',
    deviceType: 'sensor',
    className: 'SensorPlugin',
    pluginClass: SensorPlugin,
    priority: 110,
    detectRules: { protocol: 'mqtt' },
  },
];

// ─── Cache of loaded plugins ──────────────────────────────────────────
const pluginCache = new Map<string, HardwarePlugin>();

/**
 * Get all registered plugin entries
 */
export function getAllPlugins(): PluginInfo[] {
  return [...PLUGIN_REGISTRY];
}

/**
 * Get plugin entries by device type
 */
export function getPluginsByType(deviceType: string): PluginInfo[] {
  return PLUGIN_REGISTRY.filter((p) => p.deviceType === deviceType);
}

/**
 * Match a detected device to a plugin based on detect rules
 */
export function matchDevice(detected: {
  protocol?: string;
  vendorId?: string;
  port?: number;
}): PluginInfo | undefined {
  if (detected.protocol) {
    const match = PLUGIN_REGISTRY.find(
      (p) => p.detectRules.protocol === detected.protocol
    );
    if (match) return match;
  }
  if (detected.vendorId) {
    const match = PLUGIN_REGISTRY.find(
      (p) =>
        p.detectRules.usbVendorId?.toLowerCase() ===
        detected.vendorId?.toLowerCase()
    );
    if (match) return match;
  }
  if (detected.port) {
    const match = PLUGIN_REGISTRY.find(
      (p) => p.detectRules.networkPort === detected.port
    );
    if (match) return match;
  }
  return undefined;
}

/**
 * Load a plugin by device type (creates a new instance)
 */
export function loadPluginByType(deviceType: string): HardwarePlugin | null {
  const PluginClass = PLUGIN_MAP[deviceType];
  if (!PluginClass) return null;
  return new PluginClass();
}

/**
 * Get or create a plugin instance by registry entry
 */
export async function loadPlugin(entry: { deviceType: string }): Promise<HardwarePlugin | null> {
  const cacheKey = entry.deviceType;

  if (pluginCache.has(cacheKey)) {
    return pluginCache.get(cacheKey)!;
  }

  const plugin = loadPluginByType(entry.deviceType);
  if (plugin) {
    pluginCache.set(cacheKey, plugin);
  }
  return plugin;
}

/**
 * Get a fresh plugin instance for one-time execution
 */
export function createPluginInstance(deviceType: string): HardwarePlugin | null {
  const PluginClass = PLUGIN_MAP[deviceType];
  if (!PluginClass) return null;
  return new PluginClass();
}
