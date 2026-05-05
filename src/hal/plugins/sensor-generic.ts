/**
 * Sensor Array Plugin (Generic)
 * Protocol: Bluetooth (BLE)
 * Reads environmental data from sensor arrays (temperature, humidity, pressure, light, etc.).
 * Full simulation mode with realistic sensor state tracking and drift.
 */

import type {
  HardwarePlugin,
  DeviceInfo,
  DeviceState,
  ActionResult,
  ActionSchema,
} from '@/hal/types';
import { DeviceCapability as DC } from '@/hal/types';

// ─── Helpers ──────────────────────────────────────────────────────────
function randFloat(min: number, max: number, decimals = 2): number {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function makeResult(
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

function failResult(
  message: string,
  startTime: number,
  warnings: string[] = [],
): ActionResult {
  return {
    success: false,
    data: {},
    message,
    latencyMs: Date.now() - startTime,
    timestamp: Date.now(),
    warnings,
    nextSuggestedActions: [],
  };
}

// ─── Internal State ───────────────────────────────────────────────────
interface SensorReading {
  temperature: number;  // °C
  humidity: number;     // %
  pressure: number;     // hPa
  light: number;        // lux
  co2: number;          // ppm
  noise: number;        // dB
}

interface SensorThreshold {
  sensorType: string;
  min: number | null;
  max: number | null;
}

interface SensorInternalState {
  connected: boolean;
  lastReading: SensorReading;
  thresholds: SensorThreshold[];
  calibrationOffset: SensorReading;
  samplingRate: number; // Hz
  eStopped: boolean;
}

// ─── Plugin Class ─────────────────────────────────────────────────────
export class SensorPlugin implements HardwarePlugin {
  private state: SensorInternalState;
  private initialized = false;

  constructor() {
    this.state = {
      connected: false,
      lastReading: {
        temperature: 22.5,
        humidity: 45.0,
        pressure: 1013.25,
        light: 450,
        co2: 420,
        noise: 35,
      },
      thresholds: [
        { sensorType: 'temperature', min: 10, max: 35 },
        { sensorType: 'humidity', min: 20, max: 80 },
        { sensorType: 'co2', min: null, max: 1000 },
        { sensorType: 'noise', min: null, max: 85 },
      ],
      calibrationOffset: {
        temperature: 0,
        humidity: 0,
        pressure: 0,
        light: 0,
        co2: 0,
        noise: 0,
      },
      samplingRate: 10,
      eStopped: false,
    };
  }

  // ─── HardwarePlugin Interface ────────────────────────────────────

  async initialize(_config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;
    this.state.connected = true;
    this.state.eStopped = false;
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    this.state.connected = false;
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: 'sensor-sim-001',
      name: 'Sensor Array (Generic)',
      manufacturer: 'Generic Environmental Sensors',
      model: 'BLE-Sensor-Array-v2',
      deviceClass: 'sensor',
      capabilities: [DC.SENSING],
      connectionType: 'bluetooth',
      firmwareVersion: '2.1.0',
      hardwareVersion: 'rev1.3',
      serialNumber: 'SENSOR-BLE-001',
      maxUpdateRateHz: 10,
      safetyCritical: false,
      supportedActions: [
        'read_sensor', 'set_threshold', 'calibrate', 'get_history',
      ],
      metadata: {
        protocol: 'bluetooth-ble',
        simulationCapable: true,
        sensorTypes: ['temperature', 'humidity', 'pressure', 'light', 'co2', 'noise'],
      },
    };
  }

  async getState(): Promise<DeviceState> {
    return {
      deviceId: 'sensor-sim-001',
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: false,
      errorState: this.state.eStopped ? 'EMERGENCY STOP' : null,
      batteryLevel: randInt(70, 100), // BLE sensor battery
      temperature: this.state.lastReading.temperature,
      position: null,
      velocity: null,
      customState: {
        lastReading: { ...this.state.lastReading },
        samplingRate: this.state.samplingRate,
        thresholdCount: this.state.thresholds.length,
        calibrated: Object.values(this.state.calibrationOffset).every(v => v === 0),
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return failResult('Plugin not initialized', Date.now());
    }
    if (this.state.eStopped && action !== 'emergency_stop') {
      return failResult('Sensor array is in emergency stop state', Date.now());
    }

    const startTime = Date.now();

    try {
      switch (action) {
        case 'read_sensor': return this.readSensor(startTime);
        case 'set_threshold': return this.setThreshold(params, startTime);
        case 'calibrate': return this.calibrateAction(params, startTime);
        case 'get_history': return this.getHistory(params, startTime);
        case 'emergency_stop': return this.emergencyStopAction(startTime);
        default:
          return failResult(`Unknown action: ${action}`, startTime);
      }
    } catch (error) {
      return failResult(
        `Action failed: ${error instanceof Error ? error.message : String(error)}`,
        startTime,
      );
    }
  }

  getAvailableActions(): ActionSchema[] {
    return [
      {
        name: 'read_sensor',
        description: 'Read all environmental sensors and return current values',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'set_threshold',
        description: 'Set alert thresholds for a sensor type',
        parameters: {
          type: 'object',
          properties: {
            sensor_type: { type: 'string', description: 'Sensor type', enum: ['temperature', 'humidity', 'pressure', 'light', 'co2', 'noise'] },
            min: { type: 'number', description: 'Minimum threshold value (null to disable)', nullable: true },
            max: { type: 'number', description: 'Maximum threshold value (null to disable)', nullable: true },
          },
          required: ['sensor_type', 'max'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'calibrate',
        description: 'Run calibration sequence for sensors (applies offset corrections)',
        parameters: {
          type: 'object',
          properties: {
            sensor_type: { type: 'string', description: 'Specific sensor to calibrate (omit for all)', enum: ['temperature', 'humidity', 'pressure', 'light', 'co2', 'noise'] },
          },
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'get_history',
        description: 'Get historical sensor readings for a time range',
        parameters: {
          type: 'object',
          properties: {
            duration: { type: 'number', description: 'Duration in hours', default: 24, minimum: 1, maximum: 168 },
            interval: { type: 'number', description: 'Sampling interval in minutes', default: 5, minimum: 1, maximum: 60 },
          },
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    return this.emergencyStopAction(Date.now());
  }

  async calibrate(): Promise<ActionResult> {
    return this.calibrateAction({}, Date.now());
  }

  async getHealth(): Promise<Record<string, unknown>> {
    return {
      connected: this.state.connected,
      eStopped: this.state.eStopped,
      samplingRate: this.state.samplingRate,
      lastReading: { ...this.state.lastReading },
      calibrationOffset: { ...this.state.calibrationOffset },
      thresholdAlerts: this.checkThresholds(),
      initialized: this.initialized,
    };
  }

  // ─── Action Implementations ──────────────────────────────────────

  private emergencyStopAction(startTime: number): ActionResult {
    this.state.eStopped = true;
    this.state.samplingRate = 0;
    return {
      success: true,
      data: { samplingStopped: true, rate: 0 },
      message: 'EMERGENCY STOP — Sensor sampling halted',
      latencyMs: Date.now() - startTime,
      timestamp: Date.now(),
      warnings: ['Sampling has been stopped. Use calibrate() to restart.'],
      nextSuggestedActions: [],
    };
  }

  private driftReading(): void {
    // Apply small random drift to simulate real sensor behavior
    const r = this.state.lastReading;
    r.temperature = parseFloat((r.temperature + randFloat(-0.1, 0.1)).toFixed(1));
    r.humidity = parseFloat((r.humidity + randFloat(-0.5, 0.5)).toFixed(1));
    r.pressure = parseFloat((r.pressure + randFloat(-0.5, 0.5)).toFixed(2));
    r.light = Math.max(0, Math.round(r.light + randFloat(-20, 20)));
    r.co2 = Math.max(300, Math.round(r.co2 + randFloat(-5, 5)));
    r.noise = parseFloat(Math.max(30, r.noise + randFloat(-1, 1)).toFixed(1));

    // Apply calibration offsets
    r.temperature += this.state.calibrationOffset.temperature;
    r.humidity += this.state.calibrationOffset.humidity;
    r.pressure += this.state.calibrationOffset.pressure;
    r.light += this.state.calibrationOffset.light;
    r.co2 += this.state.calibrationOffset.co2;
    r.noise += this.state.calibrationOffset.noise;
  }

  private checkThresholds(): string[] {
    const alerts: string[] = [];
    const r = this.state.lastReading;

    for (const t of this.state.thresholds) {
      if (t.min !== null) {
        const val = r[t.sensorType as keyof SensorReading];
        if (typeof val === 'number' && val < t.min) {
          alerts.push(`${t.sensorType} below minimum: ${val} < ${t.min}`);
        }
      }
      if (t.max !== null) {
        const val = r[t.sensorType as keyof SensorReading];
        if (typeof val === 'number' && val > t.max) {
          alerts.push(`${t.sensorType} above maximum: ${val} > ${t.max}`);
        }
      }
    }
    return alerts;
  }

  private readSensor(startTime: number): ActionResult {
    if (!this.state.connected) {
      return failResult('Sensor not connected', startTime);
    }

    this.driftReading();
    const alerts = this.checkThresholds();

    return makeResult(
      true,
      {
        temperature: this.state.lastReading.temperature,
        humidity: this.state.lastReading.humidity,
        pressure: this.state.lastReading.pressure,
        light: this.state.lastReading.light,
        co2: this.state.lastReading.co2,
        noise: this.state.lastReading.noise,
        units: {
          temperature: '°C',
          humidity: '%',
          pressure: 'hPa',
          light: 'lux',
          co2: 'ppm',
          noise: 'dB',
        },
        alerts,
        timestamp: Date.now(),
      },
      `Sensor read: ${this.state.lastReading.temperature}°C, ${this.state.lastReading.humidity}%, ${this.state.lastReading.pressure}hPa`,
      startTime,
      alerts,
      ['set_threshold', 'get_history'],
    );
  }

  private setThreshold(params: Record<string, unknown>, startTime: number): ActionResult {
    const sensorType = (params.sensor_type as string) || '';
    const validTypes = ['temperature', 'humidity', 'pressure', 'light', 'co2', 'noise'];

    if (!validTypes.includes(sensorType)) {
      return failResult(`Invalid sensor_type: ${sensorType}. Valid: ${validTypes.join(', ')}`, startTime);
    }

    const min = params.min !== undefined && params.min !== null ? Number(params.min) : null;
    const max = params.max !== undefined && params.max !== null ? Number(params.max) : null;

    if (max === null && min === null) {
      return failResult('At least one of min or max must be provided', startTime);
    }

    // Update or add threshold
    const existing = this.state.thresholds.find(t => t.sensorType === sensorType);
    if (existing) {
      existing.min = min;
      existing.max = max;
    } else {
      this.state.thresholds.push({ sensorType, min, max });
    }

    return makeResult(
      true,
      { sensor_type: sensorType, min, max },
      `Threshold set for ${sensorType}: ${min !== null ? `min=${min}` : ''} ${max !== null ? `max=${max}` : ''}`,
      startTime,
      [],
      ['read_sensor'],
    );
  }

  private calibrateAction(params: Record<string, unknown>, startTime: number): ActionResult {
    if (this.state.eStopped) {
      // Reset e-stop on calibrate
      this.state.eStopped = false;
      this.state.samplingRate = 10;
    }

    const sensorType = params.sensor_type as string;

    if (sensorType) {
      const validTypes = ['temperature', 'humidity', 'pressure', 'light', 'co2', 'noise'];
      if (!validTypes.includes(sensorType)) {
        return failResult(`Invalid sensor_type: ${sensorType}. Valid: ${validTypes.join(', ')}`, startTime);
      }
      // Simulate calibration: set offset to near-zero
      const offset = randFloat(-0.5, 0.5, 3);
      this.state.calibrationOffset[sensorType as keyof SensorReading] = offset;
      return makeResult(
        true,
        { sensor_type: sensorType, calibrated: true, offset },
        `${sensorType} sensor calibrated (offset: ${offset})`,
        startTime,
        [],
        ['read_sensor'],
      );
    }

    // Calibrate all sensors
    const offsets: Record<string, number> = {};
    for (const key of Object.keys(this.state.calibrationOffset) as Array<keyof SensorReading>) {
      const offset = randFloat(-0.5, 0.5, 3);
      this.state.calibrationOffset[key] = offset;
      offsets[key] = offset;
    }

    return makeResult(
      true,
      { allCalibrated: true, offsets },
      `All 6 sensors calibrated`,
      startTime,
      [],
      ['read_sensor', 'get_history'],
    );
  }

  private getHistory(params: Record<string, unknown>, startTime: number): ActionResult {
    const duration = Math.min(Math.max(Number(params.duration) || 24, 1), 168); // hours
    const interval = Math.min(Math.max(Number(params.interval) || 5, 1), 60); // minutes

    const totalPoints = Math.min(Math.floor((duration * 60) / interval), 500);
    const baseReading = this.state.lastReading;

    // Generate realistic time-series data with gradual drift
    const history = Array.from({ length: totalPoints }, (_, i) => {
      const timeOffset = (totalPoints - i) * interval * 60000; // ms ago
      const timestamp = new Date(Date.now() - timeOffset).toISOString();

      // Sinusoidal pattern for temperature (day/night cycle) + noise
      const hourOfDay = new Date(Date.now() - timeOffset).getHours();
      const tempCycle = Math.sin((hourOfDay - 6) * Math.PI / 12) * 3; // ±3°C daily cycle
      const humidityCycle = -Math.sin((hourOfDay - 6) * Math.PI / 12) * 10; // inverse correlation

      return {
        timestamp,
        temperature: parseFloat((baseReading.temperature + tempCycle + randFloat(-0.3, 0.3)).toFixed(1)),
        humidity: parseFloat((baseReading.humidity + humidityCycle + randFloat(-1, 1)).toFixed(1)),
        pressure: parseFloat((baseReading.pressure + randFloat(-1, 1)).toFixed(2)),
        light: Math.max(0, Math.round(baseReading.light + Math.sin((hourOfDay - 6) * Math.PI / 12) * 300 + randFloat(-30, 30))),
        co2: Math.max(300, Math.round(baseReading.co2 + randFloat(-20, 20))),
        noise: parseFloat(Math.max(30, baseReading.noise + randFloat(-3, 3)).toFixed(1)),
      };
    });

    // Calculate statistics
    const temps = history.map(h => h.temperature);
    const humids = history.map(h => h.humidity);
    const co2s = history.map(h => h.co2);

    return makeResult(
      true,
      {
        duration_hours: duration,
        interval_minutes: interval,
        points: totalPoints,
        statistics: {
          temperature: { min: Math.min(...temps), max: Math.max(...temps), avg: parseFloat((temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1)) },
          humidity: { min: Math.min(...humids), max: Math.max(...humids), avg: parseFloat((humids.reduce((a, b) => a + b, 0) / humids.length).toFixed(1)) },
          co2: { min: Math.min(...co2s), max: Math.max(...co2s), avg: Math.round(co2s.reduce((a, b) => a + b, 0) / co2s.length) },
        },
        history: history.slice(-50), // Return last 50 points to keep response manageable
      },
      `Sensor history: ${duration}h at ${interval}min intervals (${totalPoints} points)`,
      startTime,
      [],
      ['read_sensor', 'set_threshold'],
    );
  }
}
