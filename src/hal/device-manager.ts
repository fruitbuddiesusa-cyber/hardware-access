/**
 * Device Manager — Manages all connected devices
 * PDF Spec Section 2: Universal Hardware Abstraction Layer
 */

import type {
  HardwarePlugin,
  DeviceInfo,
  DeviceState,
  ActionResult,
  ActionSchema,
} from './types';
import { getAllPlugins, loadPlugin } from './plugin-registry';

// ─── Managed Device ────────────────────────────────────────────────────
interface ManagedDevice {
  id: string;
  plugin: HardwarePlugin;
  info: DeviceInfo;
  connected: boolean;
  lastState: DeviceState | null;
  controlLoopActive: boolean;
}

// ─── Device Manager ────────────────────────────────────────────────────
class DeviceManagerClass {
  private devices: Map<string, ManagedDevice> = new Map();
  private stateCallbacks: Map<string, ((state: DeviceState) => void)[]> = new Map();
  private controlLoopIntervals: Map<string, ReturnType<typeof setInterval>> = new Map();

  /**
   * Connect to a device using a plugin
   */
  async connect(
    deviceId: string,
    pluginName: string,
    config: Record<string, unknown> = {}
  ): Promise<boolean> {
    // If already connected, disconnect first
    if (this.devices.has(deviceId)) {
      await this.disconnect(deviceId);
    }

    // Find and load plugin
    const entry = getAllPlugins().find((p) => p.name === pluginName);
    if (!entry) {
      throw new Error(`Plugin "${pluginName}" not found in registry`);
    }

    const pluginInstance = await loadPlugin(entry);
    if (!pluginInstance) {
      throw new Error(`Failed to load plugin "${pluginName}"`);
    }

    const plugin = pluginInstance as HardwarePlugin;

    // Initialize the plugin
    const initialized = await plugin.initialize({ deviceId, ...config });
    if (!initialized) {
      throw new Error(`Failed to initialize device "${deviceId}" with plugin "${pluginName}"`);
    }

    const info = plugin.getDeviceInfo();
    const managed: ManagedDevice = {
      id: deviceId,
      plugin,
      info,
      connected: true,
      lastState: null,
      controlLoopActive: false,
    };

    this.devices.set(deviceId, managed);

    // Start control loop
    this.startControlLoop(deviceId);

    return true;
  }

  /**
   * Disconnect a device safely
   */
  async disconnect(deviceId: string): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) return;

    // Stop control loop
    this.stopControlLoop(deviceId);

    // Safe shutdown
    try {
      await device.plugin.shutdown();
    } catch (error) {
      console.error(`Error shutting down device ${deviceId}:`, error);
    }

    device.connected = false;
    this.devices.delete(deviceId);
  }

  /**
   * Execute an action on a device
   */
  async executeAction(
    deviceId: string,
    action: string,
    params: Record<string, unknown> = {}
  ): Promise<ActionResult> {
    const device = this.devices.get(deviceId);
    if (!device) {
      return {
        success: false,
        data: {},
        message: `Device "${deviceId}" not found or not connected`,
        latencyMs: 0,
        timestamp: Date.now(),
        warnings: [],
        nextSuggestedActions: ['connect_device'],
      };
    }

    if (!device.connected) {
      return {
        success: false,
        data: {},
        message: `Device "${deviceId}" is not connected`,
        latencyMs: 0,
        timestamp: Date.now(),
        warnings: [],
        nextSuggestedActions: ['reconnect'],
      };
    }

    const startTime = performance.now();
    try {
      const result = await device.plugin.executeAction(action, params);
      const elapsed = performance.now() - startTime;

      return {
        ...result,
        latencyMs: parseFloat(elapsed.toFixed(2)),
        timestamp: Date.now(),
      };
    } catch (error) {
      const elapsed = performance.now() - startTime;
      return {
        success: false,
        data: {},
        message: error instanceof Error ? error.message : 'Action execution failed',
        latencyMs: parseFloat(elapsed.toFixed(2)),
        timestamp: Date.now(),
        warnings: [],
        nextSuggestedActions: ['retry', 'check_device'],
      };
    }
  }

  /**
   * Emergency stop for a specific device
   */
  async emergencyStop(deviceId: string): Promise<ActionResult> {
    const device = this.devices.get(deviceId);
    if (!device) {
      return {
        success: false,
        data: {},
        message: `Device "${deviceId}" not found`,
        latencyMs: 0,
        timestamp: Date.now(),
        warnings: [],
        nextSuggestedActions: [],
      };
    }

    const startTime = performance.now();
    try {
      const result = await device.plugin.emergencyStop();
      const elapsed = performance.now() - startTime;

      return {
        ...result,
        latencyMs: parseFloat(elapsed.toFixed(2)),
        timestamp: Date.now(),
      };
    } catch (error) {
      return {
        success: false,
        data: {},
        message: 'Emergency stop failed — hardware may be in unsafe state!',
        latencyMs: parseFloat((performance.now() - startTime).toFixed(2)),
        timestamp: Date.now(),
        warnings: ['EMERGENCY_STOP_FAILED'],
        nextSuggestedActions: ['physical_intervention'],
      };
    }
  }

  /**
   * Emergency stop ALL devices
   */
  async emergencyStopAll(): Promise<ActionResult[]> {
    const results: ActionResult[] = [];
    for (const deviceId of this.devices.keys()) {
      results.push(await this.emergencyStop(deviceId));
    }
    return results;
  }

  /**
   * Get current state of a device
   */
  async getState(deviceId: string): Promise<DeviceState | null> {
    const device = this.devices.get(deviceId);
    if (!device || !device.connected) return null;

    try {
      const state = await device.plugin.getState();
      device.lastState = state;
      return state;
    } catch {
      return device.lastState;
    }
  }

  /**
   * Get device info
   */
  getDeviceInfo(deviceId: string): DeviceInfo | null {
    const device = this.devices.get(deviceId);
    return device?.info ?? null;
  }

  /**
   * Get available actions for a device
   */
  getAvailableActions(deviceId: string): ActionSchema[] {
    const device = this.devices.get(deviceId);
    if (!device) return [];
    return device.plugin.getAvailableActions();
  }

  /**
   * Get all connected device IDs
   */
  getConnectedDevices(): string[] {
    return Array.from(this.devices.values())
      .filter((d) => d.connected)
      .map((d) => d.id);
  }

  /**
   * Check if a device is connected
   */
  isConnected(deviceId: string): boolean {
    return this.devices.get(deviceId)?.connected ?? false;
  }

  /**
   * Register a callback for state updates
   */
  onStateUpdate(deviceId: string, callback: (state: DeviceState) => void): () => void {
    if (!this.stateCallbacks.has(deviceId)) {
      this.stateCallbacks.set(deviceId, []);
    }
    this.stateCallbacks.get(deviceId)!.push(callback);

    // Return unsubscribe function
    return () => {
      const callbacks = this.stateCallbacks.get(deviceId);
      if (callbacks) {
        const idx = callbacks.indexOf(callback);
        if (idx >= 0) callbacks.splice(idx, 1);
      }
    };
  }

  /**
   * Start a control loop for polling device state
   */
  private startControlLoop(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (!device) return;

    device.controlLoopActive = true;
    const intervalMs = Math.max(100, 1000 / device.info.maxUpdateRateHz);

    const interval = setInterval(async () => {
      const d = this.devices.get(deviceId);
      if (!d || !d.connected || !d.controlLoopActive) {
        this.stopControlLoop(deviceId);
        return;
      }

      try {
        const state = await d.plugin.getState();
        d.lastState = state;

        // Notify callbacks
        const callbacks = this.stateCallbacks.get(deviceId) ?? [];
        for (const cb of callbacks) {
          try { cb(state); } catch { /* ignore */ }
        }
      } catch {
        // State poll failed — device may have disconnected
      }
    }, intervalMs);

    this.controlLoopIntervals.set(deviceId, interval);
  }

  /**
   * Stop a control loop
   */
  private stopControlLoop(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (device) device.controlLoopActive = false;

    const interval = this.controlLoopIntervals.get(deviceId);
    if (interval) {
      clearInterval(interval);
      this.controlLoopIntervals.delete(deviceId);
    }
  }

  /**
   * Shutdown all devices
   */
  async shutdownAll(): Promise<void> {
    for (const deviceId of Array.from(this.devices.keys())) {
      await this.disconnect(deviceId);
    }
  }
}

// Singleton instance
export const deviceManager = new DeviceManagerClass();
