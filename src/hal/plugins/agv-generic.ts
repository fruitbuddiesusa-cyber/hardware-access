/**
 * AGV/AMR Plugin (Generic)
 * Protocol: MQTT / ROS Bridge (WiFi)
 * Controls Automated Guided Vehicles and Autonomous Mobile Robots.
 * Full state simulation including navigation, docking, cargo, and mapping.
 *
 * Capabilities: MOVEMENT, LOCOMOTION, SENSING
 * deviceClass: "agv"
 * connectionType: "wifi"
 * maxUpdateRateHz: 10
 */

import type {
  HardwarePlugin,
  DeviceInfo,
  DeviceState,
  ActionResult,
  ActionSchema,
} from '@/hal/types';
import { DeviceCapability } from '@/hal/types';

// ─── Helpers ─────────────────────────────────────────────────────────
function randFloat(min: number, max: number, decimals = 2): number {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

function makeActionResult(
  success: boolean,
  data: Record<string, unknown>,
  message: string,
  startTime: number,
  warnings: string[] = [],
  nextSuggestedActions: string[] = [],
): ActionResult {
  return {
    success,
    data,
    message,
    latencyMs: Date.now() - startTime,
    timestamp: Date.now(),
    warnings,
    nextSuggestedActions,
  };
}

function makeErrorResult(
  message: string,
  startTime: number,
): ActionResult {
  return {
    success: false,
    data: {},
    message,
    latencyMs: Date.now() - startTime,
    timestamp: Date.now(),
    warnings: [],
    nextSuggestedActions: [],
  };
}

// ─── AGV Internal State ──────────────────────────────────────────────
interface AGVInternalState {
  connected: boolean;
  position: { x: number; y: number; theta: number };
  speed: number; // m/s
  battery: number; // percentage
  docked: boolean;
  cargo: 'empty' | 'loaded';
  mapId: string;
  navigating: boolean;
  currentDockId: string | null;
  // Navigation
  maxSpeed: number;
  payloadCapacity: number; // kg
  payloadWeight: number; // kg
  // Communication
  mqttBroker: string;
  mqttPort: number;
  // Errors
  errors: string[];
  connectedAt: number;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class AgvGenericPlugin implements HardwarePlugin {
  private state: AGVInternalState;
  private initialized = false;
  private deviceId: string;

  constructor() {
    this.deviceId = `agv-generic-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): AGVInternalState {
    return {
      connected: false,
      position: { x: 0, y: 0, theta: 0 },
      speed: 0,
      battery: 90,
      docked: false,
      cargo: 'empty',
      mapId: 'warehouse_floor_1',
      navigating: false,
      currentDockId: null,
      // Navigation
      maxSpeed: 1.5,
      payloadCapacity: 300,
      payloadWeight: 0,
      // Communication
      mqttBroker: 'mqtt://192.168.1.100',
      mqttPort: 1883,
      // Errors
      errors: [],
      connectedAt: Date.now(),
    };
  }

  async initialize(config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;

    if (config.mqttBroker !== undefined) this.state.mqttBroker = String(config.mqttBroker);
    if (config.mqttPort !== undefined) this.state.mqttPort = Number(config.mqttPort);
    if (config.mapId !== undefined) this.state.mapId = String(config.mapId);
    if (config.maxSpeed !== undefined) this.state.maxSpeed = Number(config.maxSpeed);

    // In production: would connect to MQTT broker and subscribe to AGV topics
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.navigating) {
      await this.emergencyStop();
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'AGV/AMR (Generic)',
      manufacturer: 'Generic AGV',
      model: 'AGV-Standard',
      deviceClass: 'agv',
      capabilities: [DeviceCapability.MOVEMENT, DeviceCapability.LOCOMOTION, DeviceCapability.SENSING],
      connectionType: 'wifi',
      firmwareVersion: 'agv-fw-2.4.1',
      hardwareVersion: 'AGV-v3',
      serialNumber: `AGV-${randInt(1000, 9999)}`,
      maxUpdateRateHz: 10,
      safetyCritical: false,
      supportedActions: [
        'navigate_to', 'follow_path', 'dock', 'undock',
        'load', 'unload', 'get_map', 'emergency_stop',
      ],
      metadata: {
        mqttBroker: this.state.mqttBroker,
        mqttPort: this.state.mqttPort,
        maxSpeed: this.state.maxSpeed,
        payloadCapacity: this.state.payloadCapacity,
        mapId: this.state.mapId,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Simulate battery drain during navigation
    if (this.state.navigating) {
      this.state.battery = Math.max(5, this.state.battery - randFloat(0, 0.1));
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.navigating,
      errorState: this.state.errors.length > 0 ? this.state.errors.join('; ') : null,
      batteryLevel: this.state.battery,
      temperature: randFloat(25, 45),
      position: {
        x: this.state.position.x,
        y: this.state.position.y,
        z: 0,
        roll: 0,
        pitch: 0,
        yaw: this.state.position.theta,
      },
      velocity: {
        vx: this.state.navigating ? this.state.speed : 0,
        vy: 0,
        vz: 0,
        vroll: 0,
        vpitch: 0,
        vyaw: this.state.navigating ? randFloat(-0.05, 0.05) : 0,
      },
      customState: {
        speed: this.state.speed,
        docked: this.state.docked,
        cargo: this.state.cargo,
        mapId: this.state.mapId,
        navigating: this.state.navigating,
        currentDockId: this.state.currentDockId,
        maxSpeed: this.state.maxSpeed,
        payloadCapacity: this.state.payloadCapacity,
        payloadWeight: this.state.payloadWeight,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return makeErrorResult('Plugin not initialized', Date.now());
    }

    const startTime = Date.now();

    switch (action) {
      case 'navigate_to': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.navigating) {
          return makeErrorResult('Already navigating — stop current navigation first', startTime);
        }
        if (this.state.docked) {
          return makeErrorResult('Cannot navigate while docked — undock first', startTime);
        }
        const x = Number(params.x) || 0;
        const y = Number(params.y) || 0;
        const mapFrame = (params.map_frame as string) || this.state.mapId;

        const distance = Math.sqrt(
          (x - this.state.position.x) ** 2 + (y - this.state.position.y) ** 2,
        );

        this.state.navigating = true;
        this.state.speed = Math.min(this.state.maxSpeed, 0.8);
        await sleep(Math.min(distance * 300, 2000));

        this.state.position = { x, y, theta: Math.atan2(y - this.state.position.y, x - this.state.position.x) * (180 / Math.PI) };
        this.state.navigating = false;
        this.state.speed = 0;

        // Simulate battery drain
        this.state.battery = Math.max(5, this.state.battery - distance * 0.5);

        return makeActionResult(
          true,
          {
            arrived: true,
            position: { ...this.state.position },
            distanceTraveled: `${distance.toFixed(2)}m`,
            mapFrame,
            batteryRemaining: `${this.state.battery.toFixed(1)}%`,
          },
          `Navigated to (${x}, ${y}) in frame "${mapFrame}" — ${distance.toFixed(2)}m`,
          startTime,
          this.state.battery < 20 ? ['Low battery — consider docking to charge'] : [],
          ['dock', 'load', 'navigate_to'],
        );
      }

      case 'follow_path': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.navigating) {
          return makeErrorResult('Already navigating — stop current navigation first', startTime);
        }
        if (this.state.docked) {
          return makeErrorResult('Cannot navigate while docked — undock first', startTime);
        }
        const waypoints = (params.waypoints as Array<{ x: number; y: number; theta?: number }>) || [];
        if (waypoints.length === 0) {
          return makeErrorResult('No waypoints provided', startTime);
        }

        this.state.navigating = true;
        this.state.speed = Math.min(this.state.maxSpeed, 0.6);
        await sleep(2000);

        const last = waypoints[waypoints.length - 1];
        this.state.position = { x: last.x, y: last.y, theta: last.theta || 0 };
        this.state.navigating = false;
        this.state.speed = 0;

        return makeActionResult(
          true,
          {
            waypointsCompleted: waypoints.length,
            finalPosition: { ...this.state.position },
          },
          `Path completed — ${waypoints.length} waypoints traversed`,
          startTime,
          [],
          ['dock', 'navigate_to'],
        );
      }

      case 'dock': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.docked) {
          return makeErrorResult('Already docked', startTime);
        }
        if (this.state.navigating) {
          return makeErrorResult('Cannot dock while navigating — stop first', startTime);
        }
        const dockId = (params.dock_id as string) || 'dock_1';
        await sleep(1000);
        this.state.docked = true;
        this.state.currentDockId = dockId;
        this.state.speed = 0;
        return makeActionResult(
          true,
          { docked: true, dockId, charging: true },
          `Docked at station "${dockId}" — charging started`,
          startTime,
          [],
          ['undock', 'load'],
        );
      }

      case 'undock': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (!this.state.docked) {
          return makeErrorResult('Not docked', startTime);
        }
        await sleep(500);
        const prevDockId = this.state.currentDockId;
        this.state.docked = false;
        this.state.currentDockId = null;
        return makeActionResult(
          true,
          { docked: false, previousDockId: prevDockId },
          'Undocked from station',
          startTime,
          [],
          ['navigate_to'],
        );
      }

      case 'load': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.cargo === 'loaded') {
          return makeErrorResult('Already loaded — unload first', startTime);
        }
        if (!this.state.docked) {
          return makeActionResult(
            false,
            {},
            'AGV should be docked at a loading station to load cargo',
            startTime,
            ['Loading while not docked may be unsafe'],
          );
        }
        await sleep(800);
        this.state.cargo = 'loaded';
        this.state.payloadWeight = randFloat(10, this.state.payloadCapacity);
        return makeActionResult(
          true,
          { cargo: 'loaded', payloadWeight: `${this.state.payloadWeight.toFixed(1)}kg` },
          `Cargo loaded — ${this.state.payloadWeight.toFixed(1)}kg`,
          startTime,
          [],
          ['undock', 'navigate_to'],
        );
      }

      case 'unload': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.cargo === 'empty') {
          return makeErrorResult('Not currently carrying cargo', startTime);
        }
        await sleep(800);
        const prevWeight = this.state.payloadWeight;
        this.state.cargo = 'empty';
        this.state.payloadWeight = 0;
        return makeActionResult(
          true,
          { cargo: 'empty', unloadedWeight: `${prevWeight.toFixed(1)}kg` },
          `Cargo unloaded — ${prevWeight.toFixed(1)}kg removed`,
          startTime,
          [],
          ['load', 'dock'],
        );
      }

      case 'get_map': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        return makeActionResult(
          true,
          {
            mapName: this.state.mapId,
            resolution: '0.05 m/pixel',
            size: { width: 100, height: 80 },
            origin: { x: -25, y: -20 },
            dockingStations: ['dock_1', 'dock_2', 'dock_3'],
            chargingStations: ['charge_1', 'charge_2'],
            obstacles: randInt(5, 20),
            mapUrl: `/maps/${this.state.mapId}.pgm`,
          },
          `Map data: ${this.state.mapId}`,
          startTime,
        );
      }

      case 'emergency_stop': {
        return this.emergencyStop();
      }

      default:
        return makeErrorResult(`Unknown action: ${action}`, startTime);
    }
  }

  getAvailableActions(): ActionSchema[] {
    return [
      {
        name: 'navigate_to',
        description: 'Navigate to a target position (x, y) on the current map',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X position in meters' },
            y: { type: 'number', description: 'Target Y position in meters' },
            map_frame: { type: 'string', description: 'Map frame ID (defaults to current map)' },
          },
          required: ['x', 'y'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 20000,
      },
      {
        name: 'follow_path',
        description: 'Follow a series of waypoints in order',
        parameters: {
          type: 'object',
          properties: {
            waypoints: {
              type: 'array',
              description: 'Array of {x, y, theta?} waypoints',
              items: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  theta: { type: 'number', description: 'Target orientation in degrees (optional)' },
                },
                required: ['x', 'y'],
              },
            },
          },
          required: ['waypoints'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 30000,
      },
      {
        name: 'dock',
        description: 'Dock at a charging/loading station',
        parameters: {
          type: 'object',
          properties: {
            dock_id: { type: 'string', description: 'Dock station ID', default: 'dock_1' },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 15000,
      },
      {
        name: 'undock',
        description: 'Undock from current station',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'load',
        description: 'Load cargo onto the AGV (should be docked)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 10000,
      },
      {
        name: 'unload',
        description: 'Unload cargo from the AGV',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 10000,
      },
      {
        name: 'get_map',
        description: 'Get current map data including docking stations and obstacles',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'emergency_stop',
        description: 'Immediately halt all motion (must complete within 100ms)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    // Must complete within 100ms — instant in simulation
    this.state.navigating = false;
    this.state.speed = 0;

    return {
      success: true,
      data: {
        halted: true,
        speed: 0,
        navigationCancelled: true,
      },
      message: 'EMERGENCY STOP — AGV halted',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: ['AGV emergency stopped — check surroundings before resuming'],
      nextSuggestedActions: ['navigate_to', 'dock'],
    };
  }
}
