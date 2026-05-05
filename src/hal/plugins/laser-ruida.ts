/**
 * Laser Cutter Plugin (Ruida)
 * Protocol: Ruida (USB)
 * Controls laser cutters running Ruida controller.
 * Safety-critical device with full state simulation including
 * enclosure, ventilation, and temperature tracking.
 *
 * Capabilities: MANUFACTURING
 * deviceClass: "laser"
 * connectionType: "usb"
 * maxUpdateRateHz: 10
 * safetyCritical: true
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

// ─── Laser Internal State ────────────────────────────────────────────
interface LaserInternalState {
  connected: boolean;
  power: number; // percentage 0-100
  speed: number; // mm/s
  cutting: boolean;
  paused: boolean;
  position: { x: number; y: number };
  designLoaded: string | null;
  // Safety state
  enclosureClosed: boolean;
  ventilationOn: boolean;
  temperature: number; // laser tube temperature °C
  // Device info
  workArea: { width: number; height: number };
  laserTubeHours: number;
  laserType: string;
  maxPower: number; // watts
  usbDevice: string;
  errors: string[];
  connectedAt: number;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class LaserRuidaPlugin implements HardwarePlugin {
  private state: LaserInternalState;
  private initialized = false;
  private deviceId: string;

  constructor() {
    this.deviceId = `laser-ruida-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): LaserInternalState {
    return {
      connected: false,
      power: 50,
      speed: 100,
      cutting: false,
      paused: false,
      position: { x: 0, y: 0 },
      designLoaded: null,
      // Safety
      enclosureClosed: false,
      ventilationOn: false,
      temperature: 22.0,
      // Device info
      workArea: { width: 900, height: 600 },
      laserTubeHours: 1234,
      laserType: 'CO2',
      maxPower: 80, // watts
      usbDevice: '/dev/bus/usb/001/004',
      errors: [],
      connectedAt: Date.now(),
    };
  }

  async initialize(config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;

    if (config.usbDevice !== undefined) this.state.usbDevice = String(config.usbDevice);
    if (config.laserType !== undefined) this.state.laserType = String(config.laserType);
    if (config.maxPower !== undefined) this.state.maxPower = Number(config.maxPower);

    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.cutting) {
      await this.executeAction('stop', {});
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'Laser Cutter (Ruida)',
      manufacturer: 'Ruida',
      model: `Ruida-${this.state.laserType}-${this.state.maxPower}W`,
      deviceClass: 'laser',
      capabilities: [DeviceCapability.MANUFACTURING],
      connectionType: 'usb',
      firmwareVersion: 'Ruida-RDC6445G-6.01.07',
      hardwareVersion: `Ruida-${this.state.maxPower}W-CO2`,
      serialNumber: `LASER-RD-${Math.floor(Math.random() * 9000 + 1000)}`,
      maxUpdateRateHz: 10,
      safetyCritical: true,
      supportedActions: [
        'connect', 'upload_design', 'set_power', 'set_speed',
        'start_cut', 'pause', 'stop', 'emergency_stop',
      ],
      metadata: {
        workArea: this.state.workArea,
        laserType: this.state.laserType,
        maxPowerWatts: this.state.maxPower,
        laserTubeHours: this.state.laserTubeHours,
        usbDevice: this.state.usbDevice,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Simulate temperature changes based on activity
    if (this.state.cutting) {
      this.state.temperature = randFloat(35, 55);
    } else {
      this.state.temperature = randFloat(22, 28);
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.cutting,
      errorState: this.state.errors.length > 0 ? this.state.errors.join('; ') : null,
      batteryLevel: null, // Laser cutters don't have batteries
      temperature: this.state.temperature,
      position: {
        x: this.state.position.x,
        y: this.state.position.y,
        z: 0,
        roll: 0,
        pitch: 0,
        yaw: 0,
      },
      velocity: null,
      customState: {
        power: this.state.power,
        speed: this.state.speed,
        cutting: this.state.cutting,
        paused: this.state.paused,
        designLoaded: this.state.designLoaded,
        enclosureClosed: this.state.enclosureClosed,
        ventilationOn: this.state.ventilationOn,
        laserTubeHours: this.state.laserTubeHours,
        laserType: this.state.laserType,
        maxPowerWatts: this.state.maxPower,
        workArea: this.state.workArea,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return makeErrorResult('Plugin not initialized', Date.now());
    }

    const startTime = Date.now();

    switch (action) {
      case 'connect': {
        if (this.state.connected) {
          return makeErrorResult('Already connected to laser cutter', startTime);
        }
        await sleep(500);
        this.state.connected = true;
        return makeActionResult(
          true,
          {
            connected: true,
            workArea: this.state.workArea,
            laserTubeHours: this.state.laserTubeHours,
            laserType: this.state.laserType,
            maxPower: `${this.state.maxPower}W`,
            usbDevice: this.state.usbDevice,
          },
          `Connected to Ruida laser cutter (${this.state.laserType} ${this.state.maxPower}W)`,
          startTime,
          ['Ensure enclosure is closed and ventilation is on before cutting'],
          ['upload_design'],
        );
      }

      case 'upload_design': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected — run connect first', startTime);
        }
        const filePath = (params.file_path as string) || 'design.rd';
        const format = filePath.split('.').pop() || 'rd';
        await sleep(300);
        this.state.designLoaded = filePath;
        return makeActionResult(
          true,
          {
            filePath,
            format,
            uploaded: true,
            fileSize: `${randFloat(10, 500, 0)}KB`,
          },
          `Design file "${filePath}" uploaded successfully`,
          startTime,
          [],
          ['set_power', 'set_speed', 'start_cut'],
        );
      }

      case 'set_power': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        const powerPercent = Number(params.power_percent);
        if (isNaN(powerPercent) || powerPercent < 0 || powerPercent > 100) {
          return makeErrorResult('Power must be between 0 and 100%', startTime);
        }
        this.state.power = powerPercent;
        const actualWatts = (powerPercent / 100) * this.state.maxPower;
        return makeActionResult(
          true,
          { powerPercent, actualWatts: `${actualWatts.toFixed(1)}W` },
          `Laser power set to ${powerPercent}% (${actualWatts.toFixed(1)}W)`,
          startTime,
          powerPercent > 80 ? ['HIGH POWER — increased fire risk, ensure material is compatible'] : [],
        );
      }

      case 'set_speed': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        const speedMmPerS = Number(params.speed_mm_per_s);
        if (isNaN(speedMmPerS) || speedMmPerS < 1 || speedMmPerS > 1000) {
          return makeErrorResult('Speed must be between 1 and 1000 mm/s', startTime);
        }
        this.state.speed = speedMmPerS;
        return makeActionResult(
          true,
          { speed: speedMmPerS },
          `Cutting speed set to ${speedMmPerS} mm/s`,
          startTime,
        );
      }

      case 'start_cut': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.cutting) {
          return makeErrorResult('Already cutting', startTime);
        }
        if (!this.state.designLoaded) {
          return makeErrorResult('No design loaded — upload a design first', startTime);
        }
        // Safety checks
        if (!this.state.enclosureClosed) {
          return makeActionResult(
            false,
            {},
            'Cannot start cut — laser enclosure must be closed',
            startTime,
            ['SAFETY: Enclosure must be closed to operate laser'],
          );
        }
        if (!this.state.ventilationOn) {
          return makeActionResult(
            false,
            {},
            'Cannot start cut — ventilation must be enabled',
            startTime,
            ['SAFETY: Ventilation must be on to remove fumes'],
          );
        }
        if (this.state.power === 0) {
          return makeActionResult(
            false,
            {},
            'Cannot start cut — laser power is set to 0%',
            startTime,
            ['Set appropriate power level before cutting'],
            ['set_power'],
          );
        }
        await sleep(500);
        this.state.cutting = true;
        this.state.paused = false;
        return makeActionResult(
          true,
          {
            status: 'cutting',
            power: `${this.state.power}%`,
            speed: `${this.state.speed} mm/s`,
            design: this.state.designLoaded,
            estimatedTime: `${randFloat(1, 30, 1)} min`,
          },
          `Laser cutting started — ${this.state.power}% power at ${this.state.speed} mm/s`,
          startTime,
          ['Laser is active — do not open enclosure'],
          ['pause', 'stop'],
        );
      }

      case 'pause': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (!this.state.cutting) {
          return makeErrorResult('Not currently cutting', startTime);
        }
        if (this.state.paused) {
          return makeErrorResult('Already paused', startTime);
        }
        this.state.paused = true;
        this.state.cutting = false;
        return makeActionResult(
          true,
          { status: 'paused', laserOff: true, headStopped: true },
          'Cutting paused — laser off, head stopped',
          startTime,
          [],
          ['start_cut', 'stop'],
        );
      }

      case 'stop': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        await sleep(300);
        this.state.cutting = false;
        this.state.paused = false;
        this.state.designLoaded = null;
        return makeActionResult(
          true,
          { status: 'idle', laserOff: true, headLifted: true, designCleared: true },
          'Cutting stopped — laser off, head lifted, design cleared',
          startTime,
          [],
          ['upload_design'],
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
        name: 'connect',
        description: 'Connect to Ruida laser cutter via USB',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'upload_design',
        description: 'Upload a design file (RDWorks, DXF, SVG, AI) to the laser cutter',
        parameters: {
          type: 'object',
          properties: {
            file_path: { type: 'string', description: 'Path to design file (.rd, .dxf, .svg, .ai)' },
          },
          required: ['file_path'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'set_power',
        description: 'Set laser power as percentage (0-100%)',
        parameters: {
          type: 'object',
          properties: {
            power_percent: { type: 'number', description: 'Laser power percentage', minimum: 0, maximum: 100 },
          },
          required: ['power_percent'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 200,
      },
      {
        name: 'set_speed',
        description: 'Set cutting/engraving speed in mm/s',
        parameters: {
          type: 'object',
          properties: {
            speed_mm_per_s: { type: 'number', description: 'Speed in mm/s', minimum: 1, maximum: 1000 },
          },
          required: ['speed_mm_per_s'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'start_cut',
        description: 'Start laser cutting job (requires design loaded, enclosure closed, ventilation on)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 60000,
      },
      {
        name: 'pause',
        description: 'Pause active cutting job — laser off, head stopped',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'stop',
        description: 'Stop cutting, lift laser head, clear loaded design',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'emergency_stop',
        description: 'Immediately kill laser and halt all operations (must complete within 100ms)',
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
    this.state.cutting = false;
    this.state.paused = false;
    this.state.power = 0;

    return {
      success: true,
      data: {
        laserOff: true,
        motorsHalted: true,
        powerSetTo0: true,
      },
      message: 'EMERGENCY STOP — laser killed, all motion halted',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: [
        'Laser cutter emergency stopped — verify safe state before resuming',
        'Check for any material fires before opening enclosure',
      ],
      nextSuggestedActions: ['connect'],
    };
  }
}
