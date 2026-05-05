/**
 * OctoPrint/Klipper 3D Printer Plugin
 * Implements HardwarePlugin for the AI Hardware Orchestrator.
 * Full simulation mode with internal state tracking.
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
  return new Promise((r) => setTimeout(r, ms));
}

function makeResult(
  success: boolean,
  data: Record<string, unknown>,
  message: string,
  startTime: number,
  warnings: string[] = [],
  nextSuggestedActions: string[] = []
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

// ─── Internal State ──────────────────────────────────────────────────
interface PrinterInternalState {
  connected: boolean;
  port: string;
  printing: boolean;
  paused: boolean;
  progress: number; // 0-100
  nozzleTemp: number;
  bedTemp: number;
  targetNozzleTemp: number;
  targetBedTemp: number;
  position: { X: number; Y: number; Z: number; E: number };
  currentFile: string;
  filamentRemaining: number; // meters
  currentLayer: number;
  totalLayers: number;
  emergencyStopped: boolean;
  printHistory: Array<{
    file: string;
    date: string;
    duration: string;
    status: string;
    filamentUsed: string;
  }>;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class OctoPrintPlugin implements HardwarePlugin {
  private deviceId: string;
  private initialized = false;
  private state: PrinterInternalState;
  private connectedAt: number = 0;
  private printStartTime: number = 0;

  constructor() {
    this.deviceId = `printer-octoprint-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): PrinterInternalState {
    return {
      connected: false,
      port: '',
      printing: false,
      paused: false,
      progress: 0,
      nozzleTemp: 25,
      bedTemp: 25,
      targetNozzleTemp: 0,
      targetBedTemp: 0,
      position: { X: 0, Y: 0, Z: 0, E: 0 },
      currentFile: '',
      filamentRemaining: 100,
      currentLayer: 0,
      totalLayers: 0,
      emergencyStopped: false,
      printHistory: [
        { file: 'benchy.gcode', date: '2025-01-10', duration: '1h 23m', status: 'completed', filamentUsed: '15.2m' },
        { file: 'bracket.gcode', date: '2025-01-09', duration: '0h 45m', status: 'completed', filamentUsed: '5.8m' },
        { file: 'vase.gcode', date: '2025-01-08', duration: '2h 10m', status: 'failed', filamentUsed: '22.1m' },
      ],
    };
  }

  // ─── HardwarePlugin Interface ────────────────────────────────────────

  async initialize(config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;
    this.state = this.getDefaultState();
    this.connectedAt = Date.now();
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.printing) {
      await this.executeAction('cancel_print', {});
    }
    // Cool down heaters
    this.state.targetNozzleTemp = 0;
    this.state.targetBedTemp = 0;
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'OctoPrint/Klipper 3D Printer',
      manufacturer: 'OctoPrint',
      model: 'Ender 3 V2',
      deviceClass: 'printer_3d',
      capabilities: [DeviceCapability.PRINTING, DeviceCapability.MANUFACTURING],
      connectionType: 'wifi',
      firmwareVersion: 'Marlin 2.1.2',
      hardwareVersion: 'Creality Ender 3 V2',
      serialNumber: 'OP-EC3V2-20250101',
      maxUpdateRateHz: 1,
      safetyCritical: false,
      supportedActions: [
        'connect_printer', 'upload_file', 'slice_model', 'start_print',
        'pause_print', 'resume_print', 'cancel_print', 'set_temperature',
        'move_axis', 'home_axes', 'get_printer_status', 'get_print_history',
        'extrude', 'set_bed_level', 'monitor_print', 'emergency_stop',
      ],
      metadata: {
        buildVolume: '220x220x250mm',
        nozzleDiameter: '0.4mm',
        maxNozzleTemp: 280,
        maxBedTemp: 100,
        supportedFilament: ['PLA', 'PETG', 'ABS', 'TPU'],
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Simulate temperature drift toward target
    if (this.state.targetNozzleTemp > 0) {
      const diff = this.state.targetNozzleTemp - this.state.nozzleTemp;
      this.state.nozzleTemp += diff * 0.3 + randFloat(-2, 2);
    } else {
      this.state.nozzleTemp = Math.max(25, this.state.nozzleTemp - 1 + randFloat(-0.5, 0.5));
    }
    if (this.state.targetBedTemp > 0) {
      const diff = this.state.targetBedTemp - this.state.bedTemp;
      this.state.bedTemp += diff * 0.3 + randFloat(-1, 1);
    } else {
      this.state.bedTemp = Math.max(25, this.state.bedTemp - 0.5 + randFloat(-0.3, 0.3));
    }

    // Simulate print progress
    if (this.state.printing && !this.state.paused) {
      this.state.progress = Math.min(100, this.state.progress + randFloat(0.5, 2));
      this.state.currentLayer = Math.floor((this.state.progress / 100) * this.state.totalLayers);
      if (this.state.progress >= 100) {
        this.state.printing = false;
        this.state.paused = false;
        this.state.progress = 100;
        this.state.currentLayer = this.state.totalLayers;
      }
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.printing,
      errorState: this.state.emergencyStopped ? 'EMERGENCY_STOP_ACTIVE' : null,
      batteryLevel: null,
      temperature: this.state.nozzleTemp,
      position: {
        x: this.state.position.X,
        y: this.state.position.Y,
        z: this.state.position.Z,
        roll: 0,
        pitch: 0,
        yaw: 0,
      },
      velocity: null,
      customState: {
        printing: this.state.printing,
        paused: this.state.paused,
        progress: parseFloat(this.state.progress.toFixed(1)),
        nozzleTemp: parseFloat(this.state.nozzleTemp.toFixed(1)),
        bedTemp: parseFloat(this.state.bedTemp.toFixed(1)),
        targetNozzleTemp: this.state.targetNozzleTemp,
        targetBedTemp: this.state.targetBedTemp,
        currentFile: this.state.currentFile,
        currentLayer: this.state.currentLayer,
        totalLayers: this.state.totalLayers,
        filamentRemaining: parseFloat(this.state.filamentRemaining.toFixed(1)),
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return makeResult(false, {}, 'Plugin not initialized', Date.now(), ['Call initialize() first']);
    }
    if (this.state.emergencyStopped && action !== 'emergency_stop') {
      return makeResult(false, {}, 'Emergency stop active — re-initialize to recover', Date.now());
    }

    const startTime = Date.now();

    try {
      switch (action) {
        case 'connect_printer': return await this.connectPrinter(params, startTime);
        case 'upload_file': return this.uploadFile(params, startTime);
        case 'slice_model': return await this.sliceModel(params, startTime);
        case 'start_print': return await this.startPrint(params, startTime);
        case 'pause_print': return this.pausePrint(startTime);
        case 'resume_print': return this.resumePrint(startTime);
        case 'cancel_print': return await this.cancelPrint(startTime);
        case 'set_temperature': return this.setTemperature(params, startTime);
        case 'move_axis': return await this.moveAxis(params, startTime);
        case 'home_axes': return await this.homeAxes(params, startTime);
        case 'get_printer_status': return this.getPrinterStatus(startTime);
        case 'get_print_history': return this.getPrintHistory(startTime);
        case 'extrude': return await this.extrude(params, startTime);
        case 'set_bed_level': return await this.setBedLevel(params, startTime);
        case 'monitor_print': return this.monitorPrint(startTime);
        case 'emergency_stop': return await this.emergencyStop();
        default:
          return makeResult(false, {}, `Unknown action: ${action}`, startTime);
      }
    } catch (error) {
      return makeResult(
        false,
        { error: error instanceof Error ? error.message : String(error) },
        'Action execution failed',
        startTime
      );
    }
  }

  getAvailableActions(): ActionSchema[] {
    return [
      {
        name: 'connect_printer',
        description: 'Connect to the 3D printer on specified port',
        parameters: {
          type: 'object',
          properties: {
            port: { type: 'string', description: 'Serial port (e.g. /dev/ttyUSB0)' },
          },
          required: ['port'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'upload_file',
        description: 'Upload a G-code or model file',
        parameters: {
          type: 'object',
          properties: {
            file_path: { type: 'string', description: 'Path to the file to upload' },
          },
          required: ['file_path'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'slice_model',
        description: 'Slice an STL model file into G-code',
        parameters: {
          type: 'object',
          properties: {
            stl_path: { type: 'string', description: 'Path to the STL file' },
            profile: { type: 'string', description: 'Slicing profile name', enum: ['default', 'high_quality', 'draft', 'petg', 'abs'] },
          },
          required: ['stl_path'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 30000,
      },
      {
        name: 'start_print',
        description: 'Start printing a G-code file',
        parameters: {
          type: 'object',
          properties: {
            file_id: { type: 'string', description: 'G-code file ID or name to print' },
          },
          required: ['file_id'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 2000,
      },
      {
        name: 'pause_print',
        description: 'Pause current print job',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'resume_print',
        description: 'Resume paused print job',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'cancel_print',
        description: 'Cancel current print job',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'set_temperature',
        description: 'Set nozzle or bed target temperature',
        parameters: {
          type: 'object',
          properties: {
            target: { type: 'string', description: 'Target component', enum: ['nozzle', 'bed'] },
            temp: { type: 'number', description: 'Temperature in °C', minimum: 0, maximum: 300 },
          },
          required: ['target', 'temp'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 500,
      },
      {
        name: 'move_axis',
        description: 'Move a printer axis by specified distance',
        parameters: {
          type: 'object',
          properties: {
            axis: { type: 'string', description: 'Axis to move', enum: ['X', 'Y', 'Z'] },
            distance: { type: 'number', description: 'Distance in mm' },
            speed: { type: 'number', description: 'Speed in mm/min', minimum: 100, maximum: 10000 },
          },
          required: ['axis', 'distance'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'home_axes',
        description: 'Home specified axes',
        parameters: {
          type: 'object',
          properties: {
            axes: { type: 'string', description: 'Axes to home (e.g. "XYZ")' },
          },
          required: ['axes'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'get_printer_status',
        description: 'Get full printer status',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'get_print_history',
        description: 'Get list of past print jobs',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'extrude',
        description: 'Extrude filament',
        parameters: {
          type: 'object',
          properties: {
            amount: { type: 'number', description: 'Amount in mm' },
            speed: { type: 'number', description: 'Speed in mm/min', minimum: 50, maximum: 5000 },
          },
          required: ['amount'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'set_bed_level',
        description: 'Run auto bed leveling with probe points',
        parameters: {
          type: 'object',
          properties: {
            probe_points: {
              type: 'array',
              description: 'Custom probe point coordinates',
              items: {
                type: 'object',
                properties: { x: { type: 'number' }, y: { type: 'number' } },
              },
            },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 60000,
      },
      {
        name: 'monitor_print',
        description: 'Get real-time print monitoring data',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'emergency_stop',
        description: 'Turn off all heaters and motors immediately',
        parameters: { type: 'object', properties: {}, required: [] },
        safetyLevel: 'dangerous',
        requiresConfirmation: false,
        estimatedDurationMs: 10,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    // Instant — must complete within 100ms
    this.state.printing = false;
    this.state.paused = false;
    this.state.targetNozzleTemp = 0;
    this.state.targetBedTemp = 0;
    this.state.progress = 0;
    this.state.currentLayer = 0;
    this.state.emergencyStopped = true;

    return {
      success: true,
      data: {
        motorsDisabled: true,
        heatersOff: true,
        printCancelled: true,
        nozzleTargetTemp: 0,
        bedTargetTemp: 0,
      },
      message: 'EMERGENCY STOP — All heaters off, motors disabled, print cancelled',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: ['Printer in emergency stop state. Re-initialize to recover.'],
      nextSuggestedActions: [],
    };
  }

  // ─── Action Implementations ────────────────────────────────────────

  private async connectPrinter(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const port = params.port as string;
    if (!port) {
      return makeResult(false, {}, 'port parameter required', startTime);
    }
    if (this.state.connected) {
      return makeResult(false, {}, 'Already connected — disconnect first', startTime);
    }
    await sleep(1000);
    this.state.connected = true;
    this.state.port = port;
    this.state.emergencyStopped = false;

    return makeResult(
      true,
      {
        connected: true,
        port,
        firmware: 'Marlin 2.1.2',
        machineName: 'Ender 3 V2',
        buildVolume: '220x220x250mm',
      },
      `Printer connected on ${port}`,
      startTime,
      [],
      ['home_axes', 'set_temperature']
    );
  }

  private uploadFile(params: Record<string, unknown>, startTime: number): ActionResult {
    const filePath = params.file_path as string;
    if (!filePath) {
      return makeResult(false, {}, 'file_path parameter required', startTime);
    }

    const fileName = filePath.split('/').pop() || filePath;
    const fileSize = randFloat(0.5, 50, 1);

    return makeResult(
      true,
      {
        fileId: `file_${Date.now()}`,
        fileName,
        filePath,
        size: `${fileSize} MB`,
        uploaded: true,
      },
      `File "${fileName}" uploaded (${fileSize} MB)`,
      startTime,
      [],
      ['slice_model', 'start_print']
    );
  }

  private async sliceModel(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const stlPath = params.stl_path as string;
    if (!stlPath) {
      return makeResult(false, {}, 'stl_path parameter required', startTime);
    }

    const profile = (params.profile as string) || 'default';
    const profileSettings: Record<string, { layerHeight: number; infill: number }> = {
      default: { layerHeight: 0.2, infill: 20 },
      high_quality: { layerHeight: 0.12, infill: 30 },
      draft: { layerHeight: 0.3, infill: 10 },
      petg: { layerHeight: 0.2, infill: 25 },
      abs: { layerHeight: 0.2, infill: 20 },
    };
    const settings = profileSettings[profile] || profileSettings.default;

    await sleep(1500); // Simulated slicing time

    const gcodeFile = stlPath.replace(/\.(stl|3mf)$/i, '.gcode');

    return makeResult(
      true,
      {
        inputFile: stlPath,
        outputFile: gcodeFile,
        profile,
        layerHeight: `${settings.layerHeight}mm`,
        infill: `${settings.infill}%`,
        estimatedPrintTime: `${randInt(1, 8)}h ${randInt(0, 59)}m`,
        estimatedFilament: `${randFloat(10, 200, 1)}m`,
        layers: randInt(100, 500),
        fileSize: `${randFloat(1, 30, 1)} MB`,
      },
      `Model sliced: ${settings.layerHeight}mm layers, ${settings.infill}% infill (${profile} profile)`,
      startTime,
      [],
      ['start_print']
    );
  }

  private async startPrint(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'Printer not connected', startTime, [], ['connect_printer']);
    }
    if (this.state.printing) {
      return makeResult(false, {}, 'Already printing', startTime, [], ['pause_print', 'cancel_print']);
    }

    const fileId = params.file_id as string;
    if (!fileId) {
      return makeResult(false, {}, 'file_id parameter required', startTime);
    }

    await sleep(500);
    this.state.printing = true;
    this.state.paused = false;
    this.state.currentFile = fileId;
    this.state.progress = 0;
    this.state.currentLayer = 0;
    this.state.totalLayers = randInt(100, 500);
    this.state.targetNozzleTemp = 210;
    this.state.targetBedTemp = 60;
    this.state.nozzleTemp = 210;
    this.state.bedTemp = 60;
    this.printStartTime = Date.now();

    return makeResult(
      true,
      {
        jobId: `print_${Date.now()}`,
        file: fileId,
        progress: 0,
        totalLayers: this.state.totalLayers,
        nozzleTemp: 210,
        bedTemp: 60,
        status: 'printing',
      },
      `Print started: ${fileId}`,
      startTime,
      [],
      ['monitor_print', 'pause_print']
    );
  }

  private pausePrint(startTime: number): ActionResult {
    if (!this.state.printing) {
      return makeResult(false, {}, 'Not printing', startTime);
    }
    if (this.state.paused) {
      return makeResult(false, {}, 'Already paused', startTime, [], ['resume_print']);
    }

    this.state.paused = true;

    return makeResult(
      true,
      {
        progress: parseFloat(this.state.progress.toFixed(1)),
        currentLayer: this.state.currentLayer,
        totalLayers: this.state.totalLayers,
        nozzleTemp: parseFloat(this.state.nozzleTemp.toFixed(1)),
        bedTemp: parseFloat(this.state.bedTemp.toFixed(1)),
        status: 'paused',
      },
      'Print paused',
      startTime,
      [],
      ['resume_print', 'cancel_print']
    );
  }

  private resumePrint(startTime: number): ActionResult {
    if (!this.state.paused) {
      return makeResult(false, {}, 'Not paused', startTime);
    }

    this.state.paused = false;

    return makeResult(
      true,
      { status: 'printing', currentLayer: this.state.currentLayer },
      'Print resumed',
      startTime,
      [],
      ['monitor_print', 'pause_print']
    );
  }

  private async cancelPrint(startTime: number): Promise<ActionResult> {
    if (!this.state.printing) {
      return makeResult(false, {}, 'Not printing', startTime);
    }

    await sleep(500);
    const cancelledFile = this.state.currentFile;
    const cancelledProgress = this.state.progress;
    this.state.printing = false;
    this.state.paused = false;
    this.state.progress = 0;
    this.state.currentFile = '';
    this.state.currentLayer = 0;

    return makeResult(
      true,
      { status: 'cancelled', file: cancelledFile, progressAtCancel: parseFloat(cancelledProgress.toFixed(1)) },
      `Print cancelled: ${cancelledFile} at ${cancelledProgress.toFixed(1)}%`,
      startTime,
      [],
      ['start_print', 'home_axes']
    );
  }

  private setTemperature(params: Record<string, unknown>, startTime: number): ActionResult {
    const target = params.target as string;
    const temp = Number(params.temp);

    if (!target || !['nozzle', 'bed'].includes(target)) {
      return makeResult(false, {}, 'target must be "nozzle" or "bed"', startTime);
    }
    if (isNaN(temp) || temp < 0 || temp > 300) {
      return makeResult(false, {}, 'temp must be 0-300°C', startTime);
    }

    const warnings: string[] = [];
    if (target === 'nozzle' && temp > 250) {
      warnings.push(`High nozzle temperature (${temp}°C) — ensure correct filament type`);
    }
    if (target === 'bed' && temp > 80) {
      warnings.push(`High bed temperature (${temp}°C) — ensure correct filament type`);
    }

    if (target === 'nozzle') {
      this.state.targetNozzleTemp = temp;
    } else {
      this.state.targetBedTemp = temp;
    }

    const currentTemp = target === 'nozzle' ? this.state.nozzleTemp : this.state.bedTemp;

    return makeResult(
      true,
      {
        target,
        setTemperature: temp,
        currentTemperature: parseFloat(currentTemp.toFixed(1)),
        heating: temp > currentTemp,
      },
      `${target} temperature set to ${temp}°C`,
      startTime,
      warnings,
      ['get_printer_status']
    );
  }

  private async moveAxis(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const axis = params.axis as string;
    const distance = Number(params.distance);
    const speed = Number(params.speed) || 3000;

    if (!axis || !['X', 'Y', 'Z'].includes(axis.toUpperCase())) {
      return makeResult(false, {}, 'axis must be X, Y, or Z', startTime);
    }
    if (isNaN(distance)) {
      return makeResult(false, {}, 'distance parameter required', startTime);
    }

    await sleep(Math.min(Math.abs(distance) * 10, 2000));

    const axisKey = axis.toUpperCase() as 'X' | 'Y' | 'Z';
    this.state.position[axisKey] += distance;

    return makeResult(
      true,
      {
        axis: axisKey,
        distance,
        speed,
        newPosition: { ...this.state.position },
      },
      `Moved ${axisKey}-axis by ${distance}mm at ${speed}mm/min`,
      startTime,
      [],
      ['move_axis', 'home_axes']
    );
  }

  private async homeAxes(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const axes = (params.axes as string) || 'XYZ';
    await sleep(1500);

    for (const axis of axes.toUpperCase()) {
      if (axis === 'X') this.state.position.X = 0;
      if (axis === 'Y') this.state.position.Y = 0;
      if (axis === 'Z') this.state.position.Z = 0;
    }

    return makeResult(
      true,
      { position: { ...this.state.position }, status: 'homed', axes },
      `Axes ${axes} homed successfully`,
      startTime,
      [],
      ['set_temperature', 'start_print']
    );
  }

  private getPrinterStatus(startTime: number): ActionResult {
    return makeResult(
      true,
      {
        status: this.state.printing
          ? this.state.paused
            ? 'paused'
            : 'printing'
          : 'idle',
        nozzleTemp: parseFloat(this.state.nozzleTemp.toFixed(1)),
        nozzleTarget: this.state.targetNozzleTemp,
        bedTemp: parseFloat(this.state.bedTemp.toFixed(1)),
        bedTarget: this.state.targetBedTemp,
        progress: parseFloat(this.state.progress.toFixed(1)),
        currentLayer: this.state.currentLayer,
        totalLayers: this.state.totalLayers,
        position: { ...this.state.position },
        currentFile: this.state.currentFile,
        filamentRemaining: `${this.state.filamentRemaining.toFixed(1)}m`,
      },
      'Printer status retrieved',
      startTime,
      [],
      this.state.printing ? ['monitor_print', 'pause_print'] : ['start_print', 'home_axes']
    );
  }

  private getPrintHistory(startTime: number): ActionResult {
    return makeResult(
      true,
      { prints: this.state.printHistory, totalJobs: this.state.printHistory.length },
      'Print history retrieved',
      startTime,
      [],
      ['start_print']
    );
  }

  private async extrude(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const amount = Number(params.amount);
    const speed = Number(params.speed) || 300;

    if (isNaN(amount)) {
      return makeResult(false, {}, 'amount parameter required', startTime);
    }

    await sleep(Math.min(Math.abs(amount) * 30, 3000));

    this.state.position.E += amount;
    this.state.filamentRemaining = Math.max(0, this.state.filamentRemaining - Math.abs(amount) / 1000);

    return makeResult(
      true,
      { extruded: amount, totalExtruded: parseFloat(this.state.position.E.toFixed(1)), speed, filamentRemaining: parseFloat(this.state.filamentRemaining.toFixed(1)) },
      `Extruded ${amount}mm of filament at ${speed}mm/min`,
      startTime,
      [],
      ['set_temperature', 'start_print']
    );
  }

  private async setBedLevel(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const probePoints = (params.probe_points as Array<{ x: number; y: number }>) || [
      { x: 30, y: 30 }, { x: 190, y: 30 }, { x: 110, y: 110 },
      { x: 30, y: 190 }, { x: 190, y: 190 },
    ];

    await sleep(1500); // Simulated probing

    return makeResult(
      true,
      {
        method: 'auto',
        probePoints: probePoints.length,
        adjustedPoints: probePoints.length,
        maxDeviation: `${randFloat(0.01, 0.15, 3)}mm`,
        meshSaved: true,
        mesh: probePoints.map((p) => ({
          x: p.x,
          y: p.y,
          z: randFloat(-0.1, 0.1, 3),
        })),
      },
      `Bed leveling complete (${probePoints.length} probe points)`,
      startTime,
      [],
      ['start_print', 'home_axes']
    );
  }

  private monitorPrint(startTime: number): ActionResult {
    if (!this.state.printing) {
      return makeResult(false, {}, 'Not printing', startTime, [], ['start_print']);
    }

    const elapsedMs = Date.now() - this.printStartTime;
    const elapsedMin = Math.floor(elapsedMs / 60000);
    const progressRate = this.state.progress > 0 ? elapsedMin / this.state.progress : 0;
    const estimatedRemaining = progressRate > 0 ? (100 - this.state.progress) * progressRate : 0;

    return makeResult(
      true,
      {
        printing: this.state.printing,
        paused: this.state.paused,
        progress: parseFloat(this.state.progress.toFixed(1)),
        currentLayer: this.state.currentLayer,
        totalLayers: this.state.totalLayers,
        nozzleTemp: parseFloat(this.state.nozzleTemp.toFixed(1)),
        bedTemp: parseFloat(this.state.bedTemp.toFixed(1)),
        elapsed: `${Math.floor(elapsedMin / 60)}h ${elapsedMin % 60}m`,
        estimatedTimeRemaining: `${Math.floor(estimatedRemaining / 60)}h ${Math.floor(estimatedRemaining % 60)}m`,
        file: this.state.currentFile,
        filamentRemaining: parseFloat(this.state.filamentRemaining.toFixed(1)),
      },
      'Print monitoring data',
      startTime,
      this.state.progress > 80 ? ['Print almost complete'] : [],
      this.state.progress > 80 ? ['get_printer_status'] : ['pause_print', 'monitor_print']
    );
  }
}
