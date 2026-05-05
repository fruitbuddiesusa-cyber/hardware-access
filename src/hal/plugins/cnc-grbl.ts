/**
 * CNC Machine Plugin (GRBL)
 * Protocol: GRBL (Serial)
 * Controls CNC machines running GRBL firmware.
 * Safety-critical device with full state simulation.
 *
 * Capabilities: MANUFACTURING, MOVEMENT
 * deviceClass: "cnc"
 * connectionType: "serial"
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

// ─── CNC Internal State ──────────────────────────────────────────────
interface CNCInternalState {
  connected: boolean;
  position: { x: number; y: number; z: number };
  spindleRpm: number;
  spindleDirection: 'cw' | 'ccw' | 'off';
  coolantOn: boolean;
  state: 'idle' | 'running' | 'paused' | 'alarm';
  feedRate: number;
  currentJob: string | null;
  homed: boolean;
  // Safety state
  enclosureClosed: boolean;
  ventilationOn: boolean;
  emergencyStopActive: boolean;
  // Connection
  serialPort: string;
  baudRate: number;
  grblVersion: string;
  errors: string[];
  connectedAt: number;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class CncGrblPlugin implements HardwarePlugin {
  private state: CNCInternalState;
  private initialized = false;
  private deviceId: string;

  constructor() {
    this.deviceId = `cnc-grbl-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): CNCInternalState {
    return {
      connected: false,
      position: { x: 0, y: 0, z: 0 },
      spindleRpm: 0,
      spindleDirection: 'off',
      coolantOn: false,
      state: 'idle',
      feedRate: 1000,
      currentJob: null,
      homed: false,
      // Safety
      enclosureClosed: true,
      ventilationOn: false,
      emergencyStopActive: false,
      // Connection
      serialPort: '/dev/ttyUSB0',
      baudRate: 115200,
      grblVersion: '1.1h',
      errors: [],
      connectedAt: Date.now(),
    };
  }

  async initialize(config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;

    if (config.serialPort !== undefined) this.state.serialPort = String(config.serialPort);
    if (config.baudRate !== undefined) this.state.baudRate = Number(config.baudRate);

    // In production: would open serial port and send $$ to read GRBL settings
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.state === 'running') {
      await this.executeAction('stop', {});
    }
    if (this.state.spindleDirection !== 'off') {
      this.state.spindleRpm = 0;
      this.state.spindleDirection = 'off';
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'CNC Machine (GRBL)',
      manufacturer: 'GRBL',
      model: 'GRBL-CNC-3018',
      deviceClass: 'cnc',
      capabilities: [DeviceCapability.MANUFACTURING, DeviceCapability.MOVEMENT],
      connectionType: 'serial',
      firmwareVersion: `GRBL v${this.state.grblVersion}`,
      hardwareVersion: 'CNC-3018-Pro',
      serialNumber: `CNC-GRBL-${Math.floor(Math.random() * 9000 + 1000)}`,
      maxUpdateRateHz: 10,
      safetyCritical: true,
      supportedActions: [
        'connect', 'home', 'move_to', 'set_spindle',
        'start_job', 'pause', 'stop', 'get_status', 'emergency_stop',
      ],
      metadata: {
        serialPort: this.state.serialPort,
        baudRate: this.state.baudRate,
        buildVolume: { x: 300, y: 300, z: 100 },
        grblVersion: this.state.grblVersion,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.state === 'running',
      errorState: this.state.state === 'alarm'
        ? 'ALARM state active — machine locked'
        : this.state.errors.length > 0
          ? this.state.errors.join('; ')
          : null,
      batteryLevel: null, // CNC machines don't have batteries
      temperature: this.state.spindleDirection !== 'off'
        ? randFloat(40, 75)
        : randFloat(22, 28),
      position: {
        x: this.state.position.x,
        y: this.state.position.y,
        z: this.state.position.z,
        roll: 0,
        pitch: 0,
        yaw: 0,
      },
      velocity: null,
      customState: {
        spindleRpm: this.state.spindleRpm,
        spindleDirection: this.state.spindleDirection,
        coolantOn: this.state.coolantOn,
        state: this.state.state,
        feedRate: this.state.feedRate,
        currentJob: this.state.currentJob,
        homed: this.state.homed,
        enclosureClosed: this.state.enclosureClosed,
        ventilationOn: this.state.ventilationOn,
        emergencyStopActive: this.state.emergencyStopActive,
        serialPort: this.state.serialPort,
        baudRate: this.state.baudRate,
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
          return makeErrorResult('Already connected to GRBL controller', startTime);
        }
        await sleep(500);
        this.state.connected = true;
        this.state.state = 'idle';
        return makeActionResult(
          true,
          {
            connected: true,
            firmware: `GRBL v${this.state.grblVersion}`,
            buildVolume: { x: 300, y: 300, z: 100 },
            serialPort: this.state.serialPort,
            baudRate: this.state.baudRate,
          },
          `Connected to GRBL controller on ${this.state.serialPort}`,
          startTime,
          [],
          ['home'],
        );
      }

      case 'home': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected — run connect first', startTime);
        }
        if (this.state.state === 'running') {
          return makeErrorResult('Cannot home while job is running', startTime);
        }
        if (this.state.state === 'alarm') {
          return makeErrorResult('Cannot home in ALARM state — unlock first', startTime);
        }
        await sleep(1500);
        this.state.position = { x: 0, y: 0, z: 0 };
        this.state.homed = true;
        this.state.state = 'idle';
        return makeActionResult(
          true,
          { homed: true, position: { ...this.state.position } },
          'All axes homed successfully',
          startTime,
          [],
          ['move_to'],
        );
      }

      case 'move_to': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.state === 'running') {
          return makeErrorResult('Cannot move while job is running', startTime);
        }
        if (!this.state.homed) {
          return makeActionResult(
            false,
            {},
            'Axes not homed — home first for safety',
            startTime,
            ['Moving without homing is dangerous'],
            ['home'],
          );
        }
        const x = params.x !== undefined ? Number(params.x) : this.state.position.x;
        const y = params.y !== undefined ? Number(params.y) : this.state.position.y;
        const z = params.z !== undefined ? Number(params.z) : this.state.position.z;
        const feedRate = Number(params.feed_rate) || this.state.feedRate;
        this.state.feedRate = feedRate;

        // Clamp to build volume
        const cx = Math.max(0, Math.min(300, x));
        const cy = Math.max(0, Math.min(300, y));
        const cz = Math.max(0, Math.min(100, z));

        await sleep(500);
        this.state.position = { x: cx, y: cy, z: cz };
        return makeActionResult(
          true,
          { position: { ...this.state.position }, feedRate },
          `Moved to (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)}) at ${feedRate} mm/min`,
          startTime,
          (x !== cx || y !== cy || z !== cz) ? ['Position clamped to build volume'] : [],
          ['set_spindle', 'start_job'],
        );
      }

      case 'set_spindle': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        const rpm = Number(params.rpm) || 0;
        const direction = (params.direction as string) || 'cw';
        if (rpm < 0 || rpm > 24000) {
          return makeErrorResult('RPM must be between 0 and 24000', startTime);
        }
        if (!this.state.enclosureClosed && rpm > 0) {
          return makeActionResult(
            false,
            {},
            'Cannot start spindle — enclosure must be closed',
            startTime,
            ['SAFETY: Spindle cannot run with enclosure open'],
            [],
          );
        }
        this.state.spindleRpm = rpm;
        this.state.spindleDirection = rpm > 0 ? (direction === 'ccw' ? 'ccw' : 'cw') : 'off';
        return makeActionResult(
          true,
          { rpm: this.state.spindleRpm, direction: this.state.spindleDirection },
          `Spindle ${this.state.spindleDirection === 'off' ? 'off' : `${this.state.spindleDirection.toUpperCase()} at ${this.state.spindleRpm} RPM`}`,
          startTime,
          this.state.spindleRpm > 12000 ? ['High spindle speed — ensure proper fixturing'] : [],
        );
      }

      case 'start_job': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.state === 'running') {
          return makeErrorResult('Already running a job', startTime);
        }
        if (!this.state.homed) {
          return makeErrorResult('Cannot start job — axes not homed', startTime);
        }
        if (!this.state.enclosureClosed) {
          return makeActionResult(
            false,
            {},
            'Cannot start job — enclosure must be closed',
            startTime,
            ['SAFETY: Enclosure must be closed to run CNC job'],
          );
        }
        if (this.state.spindleRpm === 0) {
          return makeActionResult(
            false,
            {},
            'Cannot start job — spindle not running',
            startTime,
            ['Set spindle speed before starting job'],
            ['set_spindle'],
          );
        }
        const gcodeFile = (params.gcode_file as string) || 'job.gcode';
        await sleep(500);
        this.state.state = 'running';
        this.state.currentJob = gcodeFile;
        // Simulate ventilation auto-on
        this.state.ventilationOn = true;
        return makeActionResult(
          true,
          {
            file: gcodeFile,
            status: 'running',
            spindleRpm: this.state.spindleRpm,
            feedRate: this.state.feedRate,
            estimatedTime: `${randFloat(5, 60, 0)} min`,
          },
          `CNC job started: ${gcodeFile}`,
          startTime,
          ['Job is running — do not open enclosure'],
          ['pause', 'stop', 'get_status'],
        );
      }

      case 'pause': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        if (this.state.state !== 'running') {
          return makeErrorResult('Not currently running a job', startTime);
        }
        this.state.state = 'paused';
        return makeActionResult(
          true,
          { state: 'paused', spindleStillOn: true },
          'Job paused (feed hold) — spindle still running',
          startTime,
          [],
          ['stop', 'start_job'],
        );
      }

      case 'stop': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        await sleep(300);
        this.state.state = 'idle';
        this.state.spindleRpm = 0;
        this.state.spindleDirection = 'off';
        this.state.coolantOn = false;
        this.state.currentJob = null;
        return makeActionResult(
          true,
          { state: 'idle', spindleOff: true, coolantOff: true, jobCancelled: true },
          'Job stopped — spindle and coolant off',
          startTime,
          [],
          ['home'],
        );
      }

      case 'get_status': {
        if (!this.state.connected) {
          return makeErrorResult('Not connected', startTime);
        }
        return makeActionResult(
          true,
          {
            state: this.state.state,
            position: { ...this.state.position },
            spindleRpm: this.state.spindleRpm,
            spindleDirection: this.state.spindleDirection,
            coolantOn: this.state.coolantOn,
            feedRate: this.state.feedRate,
            currentJob: this.state.currentJob,
            homed: this.state.homed,
            enclosureClosed: this.state.enclosureClosed,
            ventilationOn: this.state.ventilationOn,
          },
          `CNC status: ${this.state.state}`,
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
        name: 'connect',
        description: 'Connect to GRBL CNC controller via serial port',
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
        name: 'home',
        description: 'Home all axes to establish coordinate origin ($H command)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 10000,
      },
      {
        name: 'move_to',
        description: 'Move to a specific X/Y/Z position at given feed rate (G0/G1 command)',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X position in mm' },
            y: { type: 'number', description: 'Target Y position in mm' },
            z: { type: 'number', description: 'Target Z position in mm' },
            feed_rate: { type: 'number', description: 'Feed rate in mm/min', default: 1000, minimum: 1, maximum: 5000 },
          },
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 5000,
      },
      {
        name: 'set_spindle',
        description: 'Set spindle speed (RPM) and direction (M3/M4/M5 commands)',
        parameters: {
          type: 'object',
          properties: {
            rpm: { type: 'number', description: 'Spindle RPM (0-24000)', minimum: 0, maximum: 24000 },
            direction: { type: 'string', description: 'Rotation direction', enum: ['cw', 'ccw'], default: 'cw' },
          },
          required: ['rpm'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 500,
      },
      {
        name: 'start_job',
        description: 'Start a CNC job from a G-code file',
        parameters: {
          type: 'object',
          properties: {
            gcode_file: { type: 'string', description: 'G-code file name or path' },
          },
          required: ['gcode_file'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 30000,
      },
      {
        name: 'pause',
        description: 'Pause current CNC job (feed hold)',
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
        description: 'Stop current CNC job and turn off spindle and coolant',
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
        name: 'get_status',
        description: 'Get full CNC machine status (position, spindle, coolant, state)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'emergency_stop',
        description: 'Immediately halt all operations — kill spindle, feed hold, enter ALARM state (must complete within 100ms)',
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
    this.state.spindleRpm = 0;
    this.state.spindleDirection = 'off';
    this.state.coolantOn = false;
    this.state.state = 'alarm';
    this.state.currentJob = null;
    this.state.emergencyStopActive = true;

    return {
      success: true,
      data: {
        spindleOff: true,
        feedHold: true,
        coolantOff: true,
        state: 'alarm',
      },
      message: 'EMERGENCY STOP — spindle killed, feed hold, machine in ALARM state',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: [
        'Machine is in ALARM state — requires unlock before resuming',
        'All axes stopped — position may have shifted',
      ],
      nextSuggestedActions: ['get_status'],
    };
  }
}
