/**
 * ArduPilot Drone Plugin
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
interface DroneInternalState {
  connected: boolean;
  connectionStr: string;
  armed: boolean;
  flying: boolean;
  altitude: number;
  targetAltitude: number;
  gps: { lat: number; lng: number };
  speed: number;
  heading: number;
  batteryLevel: number;
  gpsSatellites: number;
  gpsLock: boolean;
  flightMode: 'STABILIZE' | 'GPS' | 'AUTO' | 'GUIDED' | 'RTL' | 'LAND';
  homePosition: { lat: number; lng: number; alt: number };
  geofence: { lat: number; lng: number; radius: number; maxAlt: number } | null;
  mission: { waypoints: Array<{ lat: number; lng: number; alt: number }>; uploadedAt: number } | null;
  livestreaming: boolean;
  emergencyStopped: boolean;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class ArduPilotDronePlugin implements HardwarePlugin {
  private deviceId: string;
  private initialized = false;
  private state: DroneInternalState;
  private connectedAt: number = 0;

  constructor() {
    this.deviceId = `drone-ardupilot-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): DroneInternalState {
    return {
      connected: false,
      connectionStr: '',
      armed: false,
      flying: false,
      altitude: 0,
      targetAltitude: 0,
      gps: { lat: 37.7749, lng: -122.4194 },
      speed: 0,
      heading: 0,
      batteryLevel: 92,
      gpsSatellites: 0,
      gpsLock: false,
      flightMode: 'STABILIZE',
      homePosition: { lat: 37.7749, lng: -122.4194, alt: 0 },
      geofence: null,
      mission: null,
      livestreaming: false,
      emergencyStopped: false,
    };
  }

  private drainBattery(amount: number): void {
    this.state.batteryLevel = Math.max(0, this.state.batteryLevel - amount);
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
    if (this.state.flying) {
      await this.executeAction('land', {});
    }
    if (this.state.armed) {
      this.state.armed = false;
    }
    if (this.state.livestreaming) {
      this.state.livestreaming = false;
    }
    this.state.connected = false;
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'ArduPilot Drone',
      manufacturer: 'ArduPilot',
      model: 'ArduCopter',
      deviceClass: 'drone',
      capabilities: [
        DeviceCapability.MOVEMENT,
        DeviceCapability.VISION,
        DeviceCapability.SENSING,
        DeviceCapability.LOCOMOTION,
      ],
      connectionType: 'wifi',
      firmwareVersion: 'ArduCopter v4.3.7',
      hardwareVersion: 'Pixhawk 6C',
      serialNumber: 'AP-AC-20250101',
      maxUpdateRateHz: 100,
      safetyCritical: true,
      supportedActions: [
        'connect_drone', 'arm', 'takeoff', 'land', 'goto_gps',
        'fly_pattern', 'capture_photo', 'capture_video',
        'start_livestream', 'stop_livestream', 'get_telemetry',
        'return_to_home', 'set_geofence', 'plan_mission', 'emergency_stop',
      ],
      metadata: {
        protocol: 'MAVLink 2.0',
        maxAltitude: 120,
        maxSpeed: 15,
        propellers: 4,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Simulate battery drain
    if (this.initialized && this.state.flying) {
      this.drainBattery(0.05);
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.flying,
      errorState: this.state.emergencyStopped ? 'EMERGENCY_STOP_ACTIVE' : null,
      batteryLevel: this.state.batteryLevel,
      temperature: this.state.flying ? randFloat(45, 65) : randFloat(28, 35),
      position: {
        x: this.state.gps.lat,
        y: this.state.gps.lng,
        z: this.state.altitude,
        roll: 0,
        pitch: 0,
        yaw: this.state.heading,
      },
      velocity: this.state.flying
        ? {
            vx: randFloat(-2, 2),
            vy: randFloat(-2, 2),
            vz: randFloat(-0.5, 0.5),
            vroll: 0,
            vpitch: 0,
            vyaw: randFloat(-5, 5),
          }
        : null,
      customState: {
        armed: this.state.armed,
        flying: this.state.flying,
        flightMode: this.state.flightMode,
        speed: this.state.speed,
        heading: this.state.heading,
        gpsSatellites: this.state.gpsSatellites,
        gpsLock: this.state.gpsLock,
        geofenceEnabled: this.state.geofence !== null,
        missionUploaded: this.state.mission !== null,
        livestreaming: this.state.livestreaming,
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
        case 'connect_drone': return await this.connectDrone(params, startTime);
        case 'arm': return await this.arm(startTime);
        case 'takeoff': return await this.takeoff(params, startTime);
        case 'land': return await this.land(startTime);
        case 'goto_gps': return await this.gotoGps(params, startTime);
        case 'fly_pattern': return await this.flyPattern(params, startTime);
        case 'capture_photo': return this.capturePhoto(startTime);
        case 'capture_video': return this.captureVideo(params, startTime);
        case 'start_livestream': return this.startLivestream(startTime);
        case 'stop_livestream': return this.stopLivestream(startTime);
        case 'get_telemetry': return this.getTelemetry(startTime);
        case 'return_to_home': return await this.returnToHome(startTime);
        case 'set_geofence': return this.setGeofence(params, startTime);
        case 'plan_mission': return this.planMission(params, startTime);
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
        name: 'connect_drone',
        description: 'Connect to the drone via MAVLink connection string',
        parameters: {
          type: 'object',
          properties: {
            connection_string: { type: 'string', description: 'MAVLink connection string (e.g. udp:127.0.0.1:14550)' },
          },
          required: ['connection_string'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'arm',
        description: 'Arm the drone motors',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 1000,
      },
      {
        name: 'takeoff',
        description: 'Take off to specified altitude',
        parameters: {
          type: 'object',
          properties: {
            altitude: { type: 'number', description: 'Altitude in meters (1-120)', minimum: 1, maximum: 120 },
          },
          required: ['altitude'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 8000,
      },
      {
        name: 'land',
        description: 'Land at current position',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 15000,
      },
      {
        name: 'goto_gps',
        description: 'Navigate to GPS coordinates',
        parameters: {
          type: 'object',
          properties: {
            lat: { type: 'number', description: 'Target latitude' },
            lng: { type: 'number', description: 'Target longitude' },
            alt: { type: 'number', description: 'Target altitude in meters' },
          },
          required: ['lat', 'lng'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 15000,
      },
      {
        name: 'fly_pattern',
        description: 'Fly a predefined pattern (circle, grid, zigzag)',
        parameters: {
          type: 'object',
          properties: {
            pattern: { type: 'string', description: 'Pattern type', enum: ['circle', 'grid', 'zigzag'] },
            params: {
              type: 'object',
              properties: {
                radius: { type: 'number', description: 'Pattern radius in meters' },
                altitude: { type: 'number', description: 'Flight altitude' },
                spacing: { type: 'number', description: 'Grid/zigzag line spacing' },
              },
            },
          },
          required: ['pattern'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 30000,
      },
      {
        name: 'capture_photo',
        description: 'Capture an aerial photo',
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
        name: 'capture_video',
        description: 'Capture a video clip',
        parameters: {
          type: 'object',
          properties: {
            duration: { type: 'number', description: 'Duration in seconds', minimum: 1, maximum: 300 },
          },
          required: ['duration'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 12000,
      },
      {
        name: 'start_livestream',
        description: 'Start live video stream',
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
        name: 'stop_livestream',
        description: 'Stop live video stream',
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
        name: 'get_telemetry',
        description: 'Get full telemetry data — altitude, speed, GPS, battery, satellites, heading',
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
        name: 'return_to_home',
        description: 'Return to home/launch position',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 20000,
      },
      {
        name: 'set_geofence',
        description: 'Set geofence parameters',
        parameters: {
          type: 'object',
          properties: {
            lat: { type: 'number', description: 'Geofence center latitude' },
            lng: { type: 'number', description: 'Geofence center longitude' },
            radius: { type: 'number', description: 'Geofence radius in meters' },
            max_alt: { type: 'number', description: 'Maximum allowed altitude in meters' },
          },
          required: ['lat', 'lng', 'radius', 'max_alt'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'plan_mission',
        description: 'Validate and store a waypoint mission',
        parameters: {
          type: 'object',
          properties: {
            waypoints: {
              type: 'array',
              description: 'Array of waypoint objects',
              items: {
                type: 'object',
                properties: {
                  lat: { type: 'number' },
                  lng: { type: 'number' },
                  alt: { type: 'number' },
                },
                required: ['lat', 'lng', 'alt'],
              },
            },
          },
          required: ['waypoints'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 5000,
      },
      {
        name: 'emergency_stop',
        description: 'Kill motors immediately — must complete within 100ms',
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
    this.state.flying = false;
    this.state.armed = false;
    this.state.altitude = 0;
    this.state.speed = 0;
    this.state.livestreaming = false;
    this.state.emergencyStopped = true;

    return {
      success: true,
      data: {
        motorsDisarmed: true,
        emergencyLanding: true,
        altitude: 0,
        gps: { ...this.state.gps },
      },
      message: 'EMERGENCY STOP — Motors killed, immediate landing',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: ['Drone is in emergency stop state. Re-initialize to recover.'],
      nextSuggestedActions: [],
    };
  }

  // ─── Action Implementations ────────────────────────────────────────

  private async connectDrone(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const connectionStr = params.connection_string as string;
    if (!connectionStr) {
      return makeResult(false, {}, 'connection_string parameter required', startTime);
    }
    if (this.state.connected) {
      return makeResult(false, {}, 'Already connected — disconnect first', startTime);
    }
    await sleep(1500);
    this.state.connected = true;
    this.state.connectionStr = connectionStr;
    this.state.gpsSatellites = randInt(8, 16);
    this.state.gpsLock = true;
    this.state.emergencyStopped = false;

    return makeResult(
      true,
      {
        connected: true,
        connectionStr,
        gpsLock: true,
        satellites: this.state.gpsSatellites,
        flightMode: this.state.flightMode,
        battery: this.state.batteryLevel,
      },
      `Drone connected via ${connectionStr}`,
      startTime,
      [],
      ['arm', 'get_telemetry']
    );
  }

  private async arm(startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'Drone not connected', startTime, [], ['connect_drone']);
    }
    if (this.state.armed) {
      return makeResult(false, {}, 'Already armed', startTime, [], ['takeoff', 'disarm']);
    }
    if (!this.state.gpsLock) {
      return makeResult(false, {}, 'No GPS lock — cannot arm', startTime);
    }
    await sleep(1000);
    this.state.armed = true;
    this.state.flightMode = 'STABILIZE';
    this.drainBattery(0.2);

    return makeResult(
      true,
      { armed: true, gpsLock: true, satellites: this.state.gpsSatellites, mode: this.state.flightMode },
      'Drone armed and ready',
      startTime,
      [],
      ['takeoff']
    );
  }

  private async takeoff(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.connected) {
      return makeResult(false, {}, 'Drone not connected', startTime, [], ['connect_drone']);
    }
    if (!this.state.armed) {
      return makeResult(false, {}, 'Not armed — arm first', startTime, [], ['arm']);
    }
    if (this.state.flying) {
      return makeResult(false, {}, 'Already flying', startTime, [], ['land', 'goto_gps']);
    }

    const altitude = Number(params.altitude) || 10;
    if (altitude < 1 || altitude > 120) {
      return makeResult(false, {}, 'Altitude must be 1-120m', startTime);
    }

    // Simulate ascent
    const ascentTimeMs = Math.min(altitude * 80, 4000);
    await sleep(ascentTimeMs);

    this.state.flying = true;
    this.state.altitude = altitude;
    this.state.targetAltitude = altitude;
    this.state.flightMode = 'GUIDED';
    this.drainBattery(1.0);

    return makeResult(
      true,
      {
        status: 'flying',
        altitude,
        targetAltitude: altitude,
        verticalSpeed: '2.5 m/s',
        heading: this.state.heading,
        battery: this.state.batteryLevel,
      },
      `Takeoff to ${altitude}m complete`,
      startTime,
      [],
      ['goto_gps', 'fly_pattern', 'capture_photo']
    );
  }

  private async land(startTime: number): Promise<ActionResult> {
    if (!this.state.flying) {
      return makeResult(false, {}, 'Not flying', startTime, [], ['takeoff']);
    }
    // Simulate descent
    const descentTimeMs = Math.min(this.state.altitude * 60, 3000);
    await sleep(descentTimeMs);

    this.state.flying = false;
    this.state.altitude = 0;
    this.state.speed = 0;
    this.state.flightMode = 'LAND';
    this.drainBattery(0.5);

    return makeResult(
      true,
      { status: 'landed', altitude: 0, battery: this.state.batteryLevel, gps: { ...this.state.gps } },
      'Landing complete',
      startTime,
      [],
      ['arm', 'takeoff']
    );
  }

  private async gotoGps(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.flying) {
      return makeResult(false, {}, 'Not flying — takeoff first', startTime, [], ['takeoff']);
    }

    const lat = Number(params.lat);
    const lng = Number(params.lng);
    const alt = params.alt !== undefined ? Number(params.alt) : this.state.altitude;

    if (isNaN(lat) || isNaN(lng)) {
      return makeResult(false, {}, 'lat and lng parameters required', startTime);
    }

    await sleep(1500);
    this.state.gps = { lat, lng };
    this.state.altitude = alt;
    this.state.flightMode = 'GPS';
    this.drainBattery(0.8);

    return makeResult(
      true,
      {
        status: 'navigating',
        target: { lat, lng, alt },
        speed: `${randFloat(3, 12, 1)} m/s`,
        heading: randInt(0, 360),
        battery: this.state.batteryLevel,
      },
      `Navigating to ${lat.toFixed(4)}, ${lng.toFixed(4)} at ${alt}m`,
      startTime,
      [],
      ['get_telemetry', 'land', 'capture_photo']
    );
  }

  private async flyPattern(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.flying) {
      return makeResult(false, {}, 'Not flying', startTime, [], ['takeoff']);
    }

    const pattern = params.pattern as string;
    if (!pattern || !['circle', 'grid', 'zigzag'].includes(pattern)) {
      return makeResult(false, {}, 'pattern must be "circle", "grid", or "zigzag"', startTime);
    }

    const patternParams = (params.params as Record<string, number>) || {};
    const radius = patternParams.radius || 50;
    const altitude = patternParams.altitude || this.state.altitude;

    await sleep(2000);
    this.state.flightMode = 'AUTO';
    this.drainBattery(2.0);

    const photosCaptured = pattern === 'grid' ? randInt(20, 100) : randInt(10, 30);

    return makeResult(
      true,
      {
        pattern,
        radius: `${radius}m`,
        altitude: `${altitude}m`,
        completed: true,
        photosCaptured,
        battery: this.state.batteryLevel,
      },
      `${pattern} pattern completed (${radius}m radius at ${altitude}m)`,
      startTime,
      [],
      ['land', 'get_telemetry', 'capture_photo']
    );
  }

  private capturePhoto(startTime: number): ActionResult {
    return makeResult(
      true,
      {
        fileUrl: `/captures/drone_photo_${Date.now()}.jpg`,
        resolution: '48MP',
        gimbalAngle: -90,
        altitude: this.state.altitude,
        gps: { ...this.state.gps },
        timestamp: Date.now(),
      },
      'Aerial photo captured',
      startTime,
      [],
      ['capture_video', 'goto_gps']
    );
  }

  private captureVideo(params: Record<string, unknown>, startTime: number): ActionResult {
    const duration = Number(params.duration) || 10;
    return makeResult(
      true,
      {
        fileUrl: `/captures/drone_video_${Date.now()}.mp4`,
        resolution: '4K',
        duration: `${duration}s`,
        codec: 'H.265',
        gps: { ...this.state.gps },
        altitude: this.state.altitude,
      },
      `${duration}s video captured`,
      startTime,
      [],
      ['capture_photo', 'start_livestream']
    );
  }

  private startLivestream(startTime: number): ActionResult {
    if (this.state.livestreaming) {
      return makeResult(false, {}, 'Already livestreaming', startTime, [], ['stop_livestream']);
    }
    this.state.livestreaming = true;
    return makeResult(
      true,
      {
        streamUrl: `rtsp://drone-cam.local:8554/live?ts=${Date.now()}`,
        resolution: '1080p',
        frameRate: '30fps',
        latency: '<200ms',
      },
      'Livestream started',
      startTime,
      [],
      ['stop_livestream', 'capture_photo']
    );
  }

  private stopLivestream(startTime: number): ActionResult {
    if (!this.state.livestreaming) {
      return makeResult(false, {}, 'Not livestreaming', startTime);
    }
    this.state.livestreaming = false;
    return makeResult(
      true,
      { streaming: false },
      'Livestream stopped',
      startTime,
      [],
      ['capture_video', 'start_livestream']
    );
  }

  private getTelemetry(startTime: number): ActionResult {
    // Slow battery drain on each telemetry read when flying
    if (this.state.flying) {
      this.drainBattery(0.1);
    }

    return makeResult(
      true,
      {
        altitude: parseFloat((this.state.altitude + randFloat(-0.5, 0.5)).toFixed(2)),
        speed: parseFloat(randFloat(0, this.state.flying ? 15 : 0, 1).toFixed(1)),
        heading: this.state.heading + randInt(-5, 5),
        battery: parseFloat(this.state.batteryLevel.toFixed(1)),
        gps: {
          lat: parseFloat((this.state.gps.lat + randFloat(-0.0001, 0.0001)).toFixed(6)),
          lng: parseFloat((this.state.gps.lng + randFloat(-0.0001, 0.0001)).toFixed(6)),
        },
        satellites: this.state.gpsSatellites,
        signalStrength: `${randInt(70, 100)}%`,
        flightMode: this.state.flightMode,
        armed: this.state.armed,
        flying: this.state.flying,
        homeDistance: `${randFloat(0, 200, 1)}m`,
      },
      'Telemetry retrieved',
      startTime,
      this.state.batteryLevel < 20 ? ['Low battery — consider landing'] : [],
      this.state.flying ? ['land', 'return_to_home'] : ['arm', 'takeoff']
    );
  }

  private async returnToHome(startTime: number): Promise<ActionResult> {
    if (!this.state.flying) {
      return makeResult(false, {}, 'Not flying', startTime, [], ['takeoff']);
    }
    await sleep(1500);
    this.state.gps = { lat: this.state.homePosition.lat, lng: this.state.homePosition.lng };
    this.state.flightMode = 'RTL';
    this.drainBattery(1.5);

    return makeResult(
      true,
      {
        status: 'returning_home',
        homePosition: { ...this.state.homePosition },
        estimatedArrival: `${randInt(30, 180)}s`,
        battery: this.state.batteryLevel,
      },
      'Returning to home position',
      startTime,
      [],
      ['land', 'get_telemetry']
    );
  }

  private setGeofence(params: Record<string, unknown>, startTime: number): ActionResult {
    const lat = Number(params.lat);
    const lng = Number(params.lng);
    const radius = Number(params.radius);
    const maxAlt = Number(params.max_alt);

    if (isNaN(lat) || isNaN(lng) || isNaN(radius) || isNaN(maxAlt)) {
      return makeResult(false, {}, 'lat, lng, radius, and max_alt parameters required', startTime);
    }

    this.state.geofence = { lat, lng, radius, maxAlt };

    return makeResult(
      true,
      { geofence: { ...this.state.geofence }, enabled: true },
      `Geofence set: center (${lat.toFixed(4)}, ${lng.toFixed(4)}), radius ${radius}m, max alt ${maxAlt}m`,
      startTime,
      [],
      ['goto_gps', 'fly_pattern']
    );
  }

  private planMission(params: Record<string, unknown>, startTime: number): ActionResult {
    const waypoints = params.waypoints as Array<{ lat: number; lng: number; alt: number }>;
    if (!waypoints || !Array.isArray(waypoints) || waypoints.length === 0) {
      return makeResult(false, {}, 'waypoints array required with at least one waypoint', startTime);
    }

    // Validate waypoints
    const warnings: string[] = [];
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      if (isNaN(Number(wp.lat)) || isNaN(Number(wp.lng)) || isNaN(Number(wp.alt))) {
        return makeResult(false, {}, `Waypoint ${i} has invalid lat/lng/alt`, startTime);
      }
      if (wp.alt > 120) {
        warnings.push(`Waypoint ${i} altitude ${wp.alt}m exceeds recommended 120m limit`);
      }
    }

    this.state.mission = { waypoints, uploadedAt: Date.now() };

    return makeResult(
      true,
      {
        missionItems: waypoints.length,
        estimatedDuration: `${waypoints.length * 2} minutes`,
        totalDistance: `${randFloat(0.5, 5, 1)} km`,
        uploaded: true,
      },
      `Mission planned with ${waypoints.length} waypoints`,
      startTime,
      warnings,
      ['arm', 'takeoff']
    );
  }
}
