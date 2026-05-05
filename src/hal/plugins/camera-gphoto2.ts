/**
 * Camera & Photogrammetry Plugin (gPhoto2)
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
interface CameraInternalState {
  connected: boolean;
  connectedPort: string;
  cameraModel: string;
  capturing: boolean;
  recording: boolean;
  liveViewing: boolean;
  settings: {
    iso: string;
    shutter: string;
    aperture: string;
    whiteBalance: string;
    focusMode: string;
  };
  batteryLevel: number;
  photoCount: number;
  storageRemaining: number; // GB
  detectedCameras: string[];
  emergencyStopped: boolean;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class GPhoto2Plugin implements HardwarePlugin {
  private deviceId: string;
  private initialized = false;
  private state: CameraInternalState;
  private connectedAt: number = 0;

  constructor() {
    this.deviceId = `camera-gphoto2-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): CameraInternalState {
    return {
      connected: false,
      connectedPort: '',
      cameraModel: '',
      capturing: false,
      recording: false,
      liveViewing: false,
      settings: {
        iso: '400',
        shutter: '1/200',
        aperture: 'f/2.8',
        whiteBalance: 'auto',
        focusMode: 'auto',
      },
      batteryLevel: 85,
      photoCount: 0,
      storageRemaining: 64,
      detectedCameras: [],
      emergencyStopped: false,
    };
  }

  private drainBattery(amount: number): void {
    this.state.batteryLevel = Math.max(0, this.state.batteryLevel - amount);
  }

  private consumeStorage(gb: number): void {
    this.state.storageRemaining = Math.max(0, parseFloat((this.state.storageRemaining - gb).toFixed(2)));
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
    if (this.state.recording) {
      this.state.recording = false;
    }
    if (this.state.liveViewing) {
      this.state.liveViewing = false;
    }
    if (this.state.capturing) {
      this.state.capturing = false;
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'Camera & Photogrammetry (gPhoto2)',
      manufacturer: 'gPhoto2',
      model: this.state.cameraModel || 'Generic DSLR',
      deviceClass: 'camera',
      capabilities: [DeviceCapability.VISION],
      connectionType: 'usb',
      firmwareVersion: 'gPhoto2 2.5.28',
      hardwareVersion: 'USB PTP',
      serialNumber: 'GP2-20250101',
      maxUpdateRateHz: 10,
      safetyCritical: false,
      supportedActions: [
        'detect_cameras', 'connect_camera', 'capture_photo', 'capture_bracket',
        'capture_timelapse', 'capture_hdr', 'set_camera_setting',
        'start_video', 'stop_video', 'live_view_start', 'live_view_stop',
        'focus', 'reconstruct_3d', 'simplify_mesh', 'export_for_printing',
        'texture_model', 'emergency_stop',
      ],
      metadata: {
        protocol: 'PTP/MTP',
        supportedFormats: ['RAW', 'JPEG', 'RAW+JPEG', 'TIFF'],
        maxResolution: '8192x5464',
        photogrammetryEngine: 'OpenMVS',
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Slow battery drain
    if (this.initialized) {
      this.drainBattery(0.005);
    }
    if (this.state.recording) {
      this.drainBattery(0.05);
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.capturing || this.state.recording || this.state.liveViewing,
      errorState: this.state.emergencyStopped ? 'EMERGENCY_STOP_ACTIVE' : null,
      batteryLevel: this.state.batteryLevel,
      temperature: this.state.recording ? randFloat(40, 55) : randFloat(25, 35),
      position: null,
      velocity: null,
      customState: {
        cameraModel: this.state.cameraModel,
        capturing: this.state.capturing,
        recording: this.state.recording,
        liveViewing: this.state.liveViewing,
        settings: { ...this.state.settings },
        photoCount: this.state.photoCount,
        storageRemaining: this.state.storageRemaining,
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
        case 'detect_cameras': return this.detectCameras(startTime);
        case 'connect_camera': return await this.connectCamera(params, startTime);
        case 'capture_photo': return await this.capturePhoto(params, startTime);
        case 'capture_bracket': return await this.captureBracket(params, startTime);
        case 'capture_timelapse': return await this.captureTimelapse(params, startTime);
        case 'capture_hdr': return await this.captureHDR(startTime);
        case 'set_camera_setting': return this.setCameraSetting(params, startTime);
        case 'start_video': return await this.startVideo(params, startTime);
        case 'stop_video': return await this.stopVideo(startTime);
        case 'live_view_start': return this.liveViewStart(startTime);
        case 'live_view_stop': return this.liveViewStop(startTime);
        case 'focus': return await this.focus(params, startTime);
        case 'reconstruct_3d': return await this.reconstruct3D(params, startTime);
        case 'simplify_mesh': return await this.simplifyMesh(params, startTime);
        case 'export_for_printing': return await this.exportForPrinting(params, startTime);
        case 'texture_model': return await this.textureModel(params, startTime);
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
        name: 'detect_cameras',
        description: 'Detect connected cameras via USB/PTP',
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
        name: 'connect_camera',
        description: 'Connect to a specific camera by port',
        parameters: {
          type: 'object',
          properties: {
            port: { type: 'string', description: 'Camera port (e.g. usb:001,004)' },
          },
          required: ['port'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'capture_photo',
        description: 'Capture a photo with specified settings',
        parameters: {
          type: 'object',
          properties: {
            settings: {
              type: 'object',
              properties: {
                iso: { type: 'string', description: 'ISO value (e.g. 100, 400, 1600)' },
                shutter: { type: 'string', description: 'Shutter speed (e.g. 1/200, 1/1000)' },
                aperture: { type: 'string', description: 'Aperture (e.g. f/2.8, f/8)' },
              },
            },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'capture_bracket',
        description: 'Capture exposure bracket sequence',
        parameters: {
          type: 'object',
          properties: {
            count: { type: 'number', description: 'Number of bracketed exposures (3-9)', minimum: 3, maximum: 9 },
            ev_step: { type: 'number', description: 'EV step between exposures', minimum: 0.3, maximum: 3 },
          },
          required: ['count'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'capture_timelapse',
        description: 'Capture a timelapse sequence',
        parameters: {
          type: 'object',
          properties: {
            interval: { type: 'number', description: 'Interval between shots in seconds', minimum: 1 },
            count: { type: 'number', description: 'Number of frames to capture', minimum: 2, maximum: 9999 },
          },
          required: ['interval', 'count'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'capture_hdr',
        description: 'Capture HDR sequence',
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
        name: 'set_camera_setting',
        description: 'Change a camera setting',
        parameters: {
          type: 'object',
          properties: {
            setting: { type: 'string', description: 'Setting name', enum: ['iso', 'shutter', 'aperture', 'whiteBalance', 'focusMode'] },
            value: { type: 'string', description: 'Setting value' },
          },
          required: ['setting', 'value'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'start_video',
        description: 'Start video recording',
        parameters: {
          type: 'object',
          properties: {
            resolution: { type: 'string', description: 'Video resolution', enum: ['1080p', '2.7K', '4K', '6K', '8K'] },
            fps: { type: 'number', description: 'Frame rate', minimum: 24, maximum: 120 },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'stop_video',
        description: 'Stop video recording',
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
        name: 'live_view_start',
        description: 'Start live view stream',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'live_view_stop',
        description: 'Stop live view stream',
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
        name: 'focus',
        description: 'Set focus mode and focus point',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', description: 'Focus mode', enum: ['auto', 'manual', 'continuous'] },
            point: { type: 'string', description: 'Focus point (e.g. "center", "flexible")' },
          },
          required: ['mode'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'reconstruct_3d',
        description: 'Reconstruct 3D model from photos using photogrammetry',
        parameters: {
          type: 'object',
          properties: {
            photos: {
              type: 'array',
              description: 'Array of photo file paths',
              items: { type: 'string' },
            },
            quality: { type: 'string', description: 'Reconstruction quality', enum: ['draft', 'medium', 'high', 'ultra'] },
          },
          required: ['photos'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 60000,
      },
      {
        name: 'simplify_mesh',
        description: 'Reduce polygon count of a 3D mesh',
        parameters: {
          type: 'object',
          properties: {
            model_path: { type: 'string', description: 'Input mesh file path' },
            target_faces: { type: 'number', description: 'Target face count', minimum: 100 },
          },
          required: ['model_path', 'target_faces'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 30000,
      },
      {
        name: 'export_for_printing',
        description: 'Export 3D model as STL for 3D printing',
        parameters: {
          type: 'object',
          properties: {
            model_path: { type: 'string', description: 'Input model file path' },
            scale: { type: 'number', description: 'Scale factor', minimum: 0.01, maximum: 100 },
          },
          required: ['model_path'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 10000,
      },
      {
        name: 'texture_model',
        description: 'Apply texture to a 3D model from photos',
        parameters: {
          type: 'object',
          properties: {
            model_path: { type: 'string', description: '3D model file path' },
            photos: {
              type: 'array',
              description: 'Array of photo file paths for texturing',
              items: { type: 'string' },
            },
          },
          required: ['model_path', 'photos'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 30000,
      },
      {
        name: 'emergency_stop',
        description: 'Immediately stop all camera operations',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: false,
        estimatedDurationMs: 10,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    // Instant — must complete within 100ms
    this.state.capturing = false;
    this.state.recording = false;
    this.state.liveViewing = false;
    this.state.emergencyStopped = true;

    return {
      success: true,
      data: {
        capturingStopped: true,
        recordingStopped: true,
        liveViewStopped: true,
      },
      message: 'EMERGENCY STOP — All camera operations halted',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: ['Camera in emergency stop state. Re-initialize to recover.'],
      nextSuggestedActions: [],
    };
  }

  // ─── Action Implementations ────────────────────────────────────────

  private detectCameras(startTime: number): ActionResult {
    // Simulate detecting cameras
    this.state.detectedCameras = ['Canon EOS R5', 'Sony A7 IV'];
    return makeResult(
      true,
      {
        cameras: this.state.detectedCameras.map((name, idx) => ({
          name,
          port: `usb:001,${String(idx + 3).padStart(3, '0')}`,
          vendorId: name.includes('Canon') ? '0x04A9' : '0x054C',
          productId: name.includes('Canon') ? '0x32C1' : '0x0A71',
        })),
        count: this.state.detectedCameras.length,
      },
      `Detected ${this.state.detectedCameras.length} camera(s)`,
      startTime,
      [],
      ['connect_camera']
    );
  }

  private async connectCamera(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const port = params.port as string;
    if (!port) {
      return makeResult(false, {}, 'port parameter required', startTime);
    }
    if (this.state.connected) {
      return makeResult(false, {}, 'Already connected — disconnect first', startTime);
    }

    await sleep(500);

    // Determine model from port
    const cameraModel = port.includes('003') ? 'Canon EOS R5' : 'Sony A7 IV';
    this.state.connected = true;
    this.state.connectedPort = port;
    this.state.cameraModel = cameraModel;
    this.state.emergencyStopped = false;

    return makeResult(
      true,
      {
        connected: true,
        port,
        model: cameraModel,
        battery: this.state.batteryLevel,
        storageRemaining: this.state.storageRemaining,
      },
      `Connected to ${cameraModel} on ${port}`,
      startTime,
      [],
      ['capture_photo', 'set_camera_setting']
    );
  }

  private async capturePhoto(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['detect_cameras', 'connect_camera']);
    }
    if (this.state.recording) {
      return makeResult(false, {}, 'Cannot capture photo while recording video', startTime, [], ['stop_video']);
    }

    this.state.capturing = true;
    await sleep(300);
    this.state.capturing = false;

    // Apply settings from params if provided
    const settings = (params.settings as Record<string, string>) || {};
    const iso = settings.iso || this.state.settings.iso;
    const shutter = settings.shutter || this.state.settings.shutter;
    const aperture = settings.aperture || this.state.settings.aperture;

    this.state.photoCount++;
    this.drainBattery(0.3);
    this.consumeStorage(0.05); // ~50MB per RAW+JPEG

    const ts = Date.now();
    return makeResult(
      true,
      {
        fileUrl: `/captures/photo_${ts}.cr3`,
        jpegUrl: `/captures/photo_${ts}.jpg`,
        resolution: '8192x5464',
        iso,
        shutter,
        aperture,
        whiteBalance: this.state.settings.whiteBalance,
        format: 'RAW+JPEG',
        fileSize: `${randFloat(15, 80, 1)}MB`,
        photoCount: this.state.photoCount,
        storageRemaining: this.state.storageRemaining,
        timestamp: ts,
      },
      `Photo captured (${iso}, ${shutter}, ${aperture})`,
      startTime,
      [],
      ['capture_photo', 'capture_bracket', 'set_camera_setting']
    );
  }

  private async captureBracket(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }
    if (this.state.recording) {
      return makeResult(false, {}, 'Cannot bracket while recording video', startTime, [], ['stop_video']);
    }

    const count = Number(params.count) || 3;
    const evStep = Number(params.ev_step) || 1;

    if (count < 3 || count > 9) {
      return makeResult(false, {}, 'count must be 3-9', startTime);
    }

    this.state.capturing = true;
    await sleep(count * 250); // Simulate bracket capture time
    this.state.capturing = false;

    const photos = Array.from({ length: count }, (_, i) => ({
      fileUrl: `/captures/bracket_${i}_${Date.now()}.cr3`,
      jpegUrl: `/captures/bracket_${i}_${Date.now()}.jpg`,
      ev: parseFloat(((i - Math.floor(count / 2)) * evStep).toFixed(1)),
    }));

    this.state.photoCount += count;
    this.drainBattery(count * 0.3);
    this.consumeStorage(count * 0.05);

    return makeResult(
      true,
      {
        photos,
        count,
        evStep,
        iso: this.state.settings.iso,
        shutter: this.state.settings.shutter,
        aperture: this.state.settings.aperture,
        totalCaptureTime: `${count * 0.25}s`,
      },
      `Captured ${count}-shot bracket (${evStep} EV step)`,
      startTime,
      [],
      ['capture_hdr', 'capture_photo']
    );
  }

  private async captureTimelapse(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }

    const interval = Number(params.interval);
    const count = Number(params.count);

    if (!interval || interval < 1) {
      return makeResult(false, {}, 'interval must be >= 1 second', startTime);
    }
    if (!count || count < 2) {
      return makeResult(false, {}, 'count must be >= 2 frames', startTime);
    }

    // In simulation, we don't actually wait for the full timelapse
    // Just report the planned sequence
    const estimatedDurationSec = interval * count;

    this.state.photoCount += count;
    this.drainBattery(count * 0.1);
    this.consumeStorage(count * 0.02);

    return makeResult(
      true,
      {
        interval: `${interval}s`,
        count,
        estimatedDuration: `${Math.floor(estimatedDurationSec / 60)}m ${estimatedDurationSec % 60}s`,
        outputDir: `/captures/timelapse_${Date.now()}/`,
        totalPhotos: count,
        iso: this.state.settings.iso,
        shutter: this.state.settings.shutter,
        aperture: this.state.settings.aperture,
      },
      `Timelapse planned: ${count} frames at ${interval}s intervals (~${Math.floor(estimatedDurationSec / 60)}m)`,
      startTime,
      [],
      ['capture_photo', 'live_view_start']
    );
  }

  private async captureHDR(startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }
    if (this.state.recording) {
      return makeResult(false, {}, 'Cannot HDR while recording video', startTime, [], ['stop_video']);
    }

    const brackets = 5;
    const evRange = 2;

    this.state.capturing = true;
    await sleep(brackets * 250);
    this.state.capturing = false;

    const photos = Array.from({ length: brackets }, (_, i) => ({
      fileUrl: `/captures/hdr_${i}_${Date.now()}.cr3`,
      ev: parseFloat((-evRange + (i * (2 * evRange) / (brackets - 1))).toFixed(1)),
    }));

    const mergedUrl = `/captures/hdr_merged_${Date.now()}.tiff`;

    this.state.photoCount += brackets;
    this.drainBattery(brackets * 0.3);
    this.consumeStorage(brackets * 0.06);

    return makeResult(
      true,
      {
        photos,
        mergedUrl,
        brackets,
        evRange: `±${evRange} EV`,
        resolution: '8192x5464',
        bitDepth: '14-bit',
      },
      `HDR captured: ${brackets} brackets (±${evRange} EV)`,
      startTime,
      [],
      ['capture_photo', 'capture_bracket']
    );
  }

  private setCameraSetting(params: Record<string, unknown>, startTime: number): ActionResult {
    const setting = params.setting as string;
    const value = params.value as string;

    if (!setting || !value) {
      return makeResult(false, {}, 'setting and value parameters required', startTime);
    }

    const validSettings: Record<string, string[]> = {
      iso: ['100', '200', '400', '800', '1600', '3200', '6400', '12800'],
      shutter: ['1/8000', '1/4000', '1/2000', '1/1000', '1/500', '1/250', '1/200', '1/125', '1/60', '1/30', '1/15', '1/8', '1/4', '1/2', '1', '2', '4', '8', '15', '30'],
      aperture: ['f/1.4', 'f/1.8', 'f/2', 'f/2.8', 'f/4', 'f/5.6', 'f/8', 'f/11', 'f/16', 'f/22'],
      whiteBalance: ['auto', 'daylight', 'cloudy', 'tungsten', 'fluorescent', 'flash', 'custom'],
      focusMode: ['auto', 'manual', 'continuous'],
    };

    if (!validSettings[setting]) {
      return makeResult(false, {}, `Unknown setting: ${setting}. Valid: ${Object.keys(validSettings).join(', ')}`, startTime);
    }

    // Store in settings (allow any value for flexibility, but warn if unusual)
    const warnings: string[] = [];
    const key = setting as keyof typeof this.state.settings;
    this.state.settings[key] = value;

    if (validSettings[setting].length > 0 && !validSettings[setting].includes(value)) {
      warnings.push(`Value "${value}" not in standard range for ${setting}`);
    }

    return makeResult(
      true,
      { setting, value, applied: true },
      `Camera setting ${setting} set to ${value}`,
      startTime,
      warnings,
      ['capture_photo', 'set_camera_setting']
    );
  }

  private async startVideo(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }
    if (this.state.recording) {
      return makeResult(false, {}, 'Already recording', startTime, [], ['stop_video']);
    }

    const resolution = (params.resolution as string) || '4K';
    const fps = Number(params.fps) || 30;

    const warnings: string[] = [];
    if (resolution === '8K') {
      warnings.push('8K recording will consume storage rapidly');
    }
    if (fps > 60) {
      warnings.push('High frame rate recording may overheat sensor');
    }

    await sleep(300);
    this.state.recording = true;

    return makeResult(
      true,
      {
        recording: true,
        fileUrl: `/captures/video_${Date.now()}.mp4`,
        resolution,
        frameRate: `${fps}fps`,
        codec: 'H.265',
        bitDepth: '10-bit',
      },
      `Video recording started (${resolution} @ ${fps}fps)`,
      startTime,
      warnings,
      ['stop_video', 'set_camera_setting']
    );
  }

  private async stopVideo(startTime: number): Promise<ActionResult> {
    if (!this.state.recording) {
      return makeResult(false, {}, 'Not recording', startTime);
    }

    await sleep(500);
    this.state.recording = false;

    const duration = randInt(5, 300);
    const fileSize = randFloat(100, 4000, 0);
    this.drainBattery(duration * 0.02);
    this.consumeStorage(fileSize / 1000);

    return makeResult(
      true,
      {
        fileUrl: `/captures/video_${Date.now()}.mp4`,
        duration: `${duration}s`,
        fileSize: `${fileSize}MB`,
        resolution: '4K',
        codec: 'H.265',
      },
      `Video recording stopped (${duration}s, ${fileSize}MB)`,
      startTime,
      [],
      ['capture_photo', 'start_video']
    );
  }

  private liveViewStart(startTime: number): ActionResult {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }
    if (this.state.liveViewing) {
      return makeResult(false, {}, 'Live view already active', startTime, [], ['live_view_stop']);
    }

    this.state.liveViewing = true;

    return makeResult(
      true,
      {
        streamUrl: `rtsp://camera-local:8554/liveview?ts=${Date.now()}`,
        resolution: '1024x680',
        fps: 25,
        encoding: 'MJPEG',
      },
      'Live view started',
      startTime,
      [],
      ['live_view_stop', 'capture_photo', 'focus']
    );
  }

  private liveViewStop(startTime: number): ActionResult {
    if (!this.state.liveViewing) {
      return makeResult(false, {}, 'Live view not active', startTime);
    }
    this.state.liveViewing = false;

    return makeResult(
      true,
      { streaming: false },
      'Live view stopped',
      startTime,
      [],
      ['capture_photo', 'live_view_start']
    );
  }

  private async focus(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'No camera connected', startTime, [], ['connect_camera']);
    }

    const mode = (params.mode as string) || 'auto';
    const point = (params.point as string) || 'center';

    if (!['auto', 'manual', 'continuous'].includes(mode)) {
      return makeResult(false, {}, 'mode must be auto, manual, or continuous', startTime);
    }

    await sleep(500);
    this.state.settings.focusMode = mode;

    return makeResult(
      true,
      { mode, point, confirmed: true, focusDistance: mode === 'manual' ? randFloat(0.3, 10, 2) : null },
      `Focus ${mode} at ${point}`,
      startTime,
      [],
      ['capture_photo', 'set_camera_setting']
    );
  }

  private async reconstruct3D(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const photos = params.photos as string[];
    const quality = (params.quality as string) || 'high';

    if (!photos || !Array.isArray(photos) || photos.length === 0) {
      return makeResult(false, {}, 'photos array required with at least one photo path', startTime);
    }

    const qualityMultipliers: Record<string, number> = {
      draft: 0.5,
      medium: 1,
      high: 2,
      ultra: 4,
    };
    const multiplier = qualityMultipliers[quality] || 1;

    // Simulate processing time based on quality and photo count
    const processingTimeMs = Math.min(photos.length * 100 * multiplier, 5000);
    await sleep(processingTimeMs);

    const pointCount = randInt(100000, 5000000);
    const faceCount = randInt(50000, 2000000);

    return makeResult(
      true,
      {
        inputFileCount: photos.length,
        quality,
        outputModel: `/models/reconstruction_${Date.now()}.ply`,
        pointCount,
        faceCount,
        boundingBox: {
          x: randFloat(10, 200, 1),
          y: randFloat(10, 200, 1),
          z: randFloat(10, 200, 1),
        },
        processingTime: `${randInt(5, 60)} minutes`,
        textureResolution: '4096x4096',
      },
      `3D reconstruction complete (${quality} quality, ${photos.length} photos, ${faceCount.toLocaleString()} faces)`,
      startTime,
      quality === 'draft' ? ['Draft quality may have insufficient detail for printing'] : [],
      ['simplify_mesh', 'texture_model', 'export_for_printing']
    );
  }

  private async simplifyMesh(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const modelPath = params.model_path as string;
    const targetFaces = Number(params.target_faces);

    if (!modelPath) {
      return makeResult(false, {}, 'model_path parameter required', startTime);
    }
    if (isNaN(targetFaces) || targetFaces < 100) {
      return makeResult(false, {}, 'target_faces must be >= 100', startTime);
    }

    await sleep(1000);

    const originalFaces = randInt(500000, 5000000);
    const actualFaces = targetFaces + randInt(-1000, 1000);
    const reductionRatio = ((1 - targetFaces / originalFaces) * 100).toFixed(1);

    return makeResult(
      true,
      {
        outputFile: `/models/simplified_${Date.now()}.ply`,
        inputFile: modelPath,
        originalFaces,
        targetFaces,
        actualFaces,
        reductionRatio: `${reductionRatio}%`,
        qualityPreserved: Number(reductionRatio) < 95,
      },
      `Mesh simplified from ${originalFaces.toLocaleString()} to ~${targetFaces.toLocaleString()} faces (${reductionRatio}% reduction)`,
      startTime,
      Number(reductionRatio) > 95 ? ['Extreme mesh reduction may lose important details'] : [],
      ['export_for_printing', 'texture_model']
    );
  }

  private async exportForPrinting(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const modelPath = params.model_path as string;
    const scale = Number(params.scale) || 1;

    if (!modelPath) {
      return makeResult(false, {}, 'model_path parameter required', startTime);
    }

    await sleep(800);

    const fileSize = randFloat(1, 50, 1);

    return makeResult(
      true,
      {
        outputFile: `/exports/model_${Date.now()}.stl`,
        inputFile: modelPath,
        format: 'STL',
        scale,
        fileSize: `${fileSize}MB`,
        manifold: true,
        watertight: true,
        readyForPrint: true,
        boundingBox: {
          x: randFloat(10, 200, 1) * scale,
          y: randFloat(10, 200, 1) * scale,
          z: randFloat(10, 200, 1) * scale,
        },
      },
      `Model exported as STL (scale: ${scale}x, ${fileSize}MB, manifold: true)`,
      startTime,
      scale > 10 ? ['Large scale factor — verify it fits your printer build volume'] : [],
      ['simplify_mesh', 'texture_model']
    );
  }

  private async textureModel(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const modelPath = params.model_path as string;
    const photos = params.photos as string[];

    if (!modelPath) {
      return makeResult(false, {}, 'model_path parameter required', startTime);
    }
    if (!photos || !Array.isArray(photos) || photos.length === 0) {
      return makeResult(false, {}, 'photos array required with at least one photo path', startTime);
    }

    await sleep(1500);

    return makeResult(
      true,
      {
        outputFile: `/models/textured_${Date.now()}.obj`,
        inputFile: modelPath,
        textureCount: photos.length,
        textureResolution: '4096x4096',
        textureFormat: 'PNG',
        uvMapped: true,
        textureCoverage: `${randFloat(85, 100, 1)}%`,
      },
      `Model textured with ${photos.length} photo(s) (${randFloat(85, 100, 1)}% coverage)`,
      startTime,
      [],
      ['export_for_printing', 'simplify_mesh']
    );
  }
}
