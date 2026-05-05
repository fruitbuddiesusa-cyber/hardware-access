/**
 * Phone Control Plugin (ADB/iOS)
 * Protocol: ADB (Android Debug Bridge) / libimobiledevice (iOS)
 * Controls Android phones via ADB and iOS devices via libimobiledevice.
 * Full simulation mode with realistic internal state tracking.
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

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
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
interface PhoneInternalState {
  connected: boolean;
  deviceId: string;
  currentApp: string;
  screenOn: boolean;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  location: { lat: number; lng: number };
  battery: number;
  mirroringActive: boolean;
  installedApps: string[];
  contacts: Array<{ name: string; number: string }>;
  notifications: Array<{ app: string; title: string; time: string }>;
}

// ─── Plugin Class ─────────────────────────────────────────────────────
export class PhoneADBPlugin implements HardwarePlugin {
  private state: PhoneInternalState;
  private initialized = false;
  private eStopped = false;

  constructor() {
    this.state = {
      connected: false,
      deviceId: '',
      currentApp: 'com.android.launcher',
      screenOn: true,
      wifiEnabled: true,
      bluetoothEnabled: true,
      location: { lat: 37.7749, lng: -122.4194 },
      battery: 78,
      mirroringActive: false,
      installedApps: [
        'com.android.settings',
        'com.google.android.apps.maps',
        'com.android.camera',
        'com.whatsapp',
        'com.instagram',
        'com.twitter.android',
        'com.slack',
        'com.spotify.music',
        'com.android.chrome',
        'com.android.vending',
      ],
      contacts: [
        { name: 'Alice Johnson', number: '+1-555-0101' },
        { name: 'Bob Smith', number: '+1-555-0102' },
        { name: 'Carol Davis', number: '+1-555-0103' },
        { name: 'David Lee', number: '+1-555-0104' },
        { name: 'Eva Martinez', number: '+1-555-0105' },
      ],
      notifications: [
        { app: 'WhatsApp', title: 'New message from Alice', time: '2m ago' },
        { app: 'Gmail', title: 'Meeting reminder: 3 PM', time: '15m ago' },
        { app: 'Slack', title: 'New mention in #general', time: '1h ago' },
      ],
    };
  }

  // ─── HardwarePlugin Interface ────────────────────────────────────

  async initialize(_config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;
    this.eStopped = false;
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.mirroringActive) {
      this.state.mirroringActive = false;
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.state.deviceId || 'phone-sim-001',
      name: 'Phone Control (ADB/iOS)',
      manufacturer: 'Google (ADB)',
      model: this.state.connected ? 'Pixel 7 Pro' : 'Simulated Phone',
      deviceClass: 'phone',
      capabilities: [DC.COMMUNICATION, DC.VISION, DC.MANIPULATION],
      connectionType: 'usb',
      firmwareVersion: 'Android 14 / API 34',
      hardwareVersion: 'rev2.1',
      serialNumber: this.state.deviceId || 'SIM-PIXEL7-001',
      maxUpdateRateHz: 10,
      safetyCritical: false,
      supportedActions: [
        'detect_devices', 'connect_device', 'screenshot', 'screen_record',
        'tap', 'swipe', 'type_text', 'press_key', 'open_app', 'close_app',
        'list_apps', 'install_app', 'uninstall_app', 'pull_file', 'push_file',
        'get_location', 'set_location', 'take_phone_photo', 'get_notifications',
        'read_screen', 'send_intent', 'toggle_wifi', 'toggle_bluetooth',
        'get_contacts', 'send_sms', 'make_call', 'screen_mirror',
      ],
      metadata: { protocol: 'adb', simulationCapable: true },
    };
  }

  async getState(): Promise<DeviceState> {
    return {
      deviceId: this.state.deviceId || 'phone-sim-001',
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: false,
      errorState: this.eStopped ? 'EMERGENCY STOP' : null,
      batteryLevel: this.state.battery,
      temperature: randFloat(28, 35),
      position: null,
      velocity: null,
      customState: {
        currentApp: this.state.currentApp,
        screenOn: this.state.screenOn,
        wifiEnabled: this.state.wifiEnabled,
        bluetoothEnabled: this.state.bluetoothEnabled,
        location: { ...this.state.location },
        mirroringActive: this.state.mirroringActive,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return failResult('Plugin not initialized', Date.now());
    }
    if (this.eStopped && action !== 'emergency_stop') {
      return failResult('Device is in emergency stop state', Date.now());
    }

    const startTime = Date.now();

    try {
      switch (action) {
        case 'detect_devices': return this.detectDevices(startTime);
        case 'connect_device': return this.connectDevice(params, startTime);
        case 'screenshot': return this.screenshot(startTime);
        case 'screen_record': return this.screenRecord(params, startTime);
        case 'tap': return this.tap(params, startTime);
        case 'swipe': return this.swipe(params, startTime);
        case 'type_text': return this.typeText(params, startTime);
        case 'press_key': return this.pressKey(params, startTime);
        case 'open_app': return this.openApp(params, startTime);
        case 'close_app': return this.closeApp(params, startTime);
        case 'list_apps': return this.listApps(startTime);
        case 'install_app': return this.installApp(params, startTime);
        case 'uninstall_app': return this.uninstallApp(params, startTime);
        case 'pull_file': return this.pullFile(params, startTime);
        case 'push_file': return this.pushFile(params, startTime);
        case 'get_location': return this.getLocation(startTime);
        case 'set_location': return this.setLocation(params, startTime);
        case 'take_phone_photo': return this.takePhonePhoto(startTime);
        case 'get_notifications': return this.getNotifications(startTime);
        case 'read_screen': return this.readScreen(startTime);
        case 'send_intent': return this.sendIntent(params, startTime);
        case 'toggle_wifi': return this.toggleWifi(params, startTime);
        case 'toggle_bluetooth': return this.toggleBluetooth(params, startTime);
        case 'get_contacts': return this.getContacts(startTime);
        case 'send_sms': return this.sendSms(params, startTime);
        case 'make_call': return this.makeCall(params, startTime);
        case 'screen_mirror': return this.screenMirror(params, startTime);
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
        name: 'detect_devices',
        description: 'List connected phones via ADB/idevice detection',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'connect_device',
        description: 'Connect to a phone by device ID',
        parameters: {
          type: 'object',
          properties: {
            device_id: { type: 'string', description: 'ADB device serial or UDID' },
          },
          required: ['device_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1500,
      },
      {
        name: 'screenshot',
        description: 'Capture phone screen and return image info',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'screen_record',
        description: 'Record phone screen for a specified duration',
        parameters: {
          type: 'object',
          properties: {
            duration: { type: 'number', description: 'Recording duration in seconds', default: 10, minimum: 1, maximum: 180 },
          },
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 12000,
      },
      {
        name: 'tap',
        description: 'Tap at screen coordinates',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X coordinate (px)', minimum: 0, maximum: 2400 },
            y: { type: 'number', description: 'Y coordinate (px)', minimum: 0, maximum: 1080 },
          },
          required: ['x', 'y'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'swipe',
        description: 'Perform a swipe gesture between two points',
        parameters: {
          type: 'object',
          properties: {
            x1: { type: 'number', description: 'Start X coordinate', minimum: 0 },
            y1: { type: 'number', description: 'Start Y coordinate', minimum: 0 },
            x2: { type: 'number', description: 'End X coordinate', minimum: 0 },
            y2: { type: 'number', description: 'End Y coordinate', minimum: 0 },
            duration: { type: 'number', description: 'Swipe duration in ms', default: 300, minimum: 50, maximum: 2000 },
          },
          required: ['x1', 'y1', 'x2', 'y2'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'type_text',
        description: 'Type text on the device keyboard',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'Text to type' },
          },
          required: ['text'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'press_key',
        description: 'Press a hardware or software key',
        parameters: {
          type: 'object',
          properties: {
            key: { type: 'string', description: 'Key name', enum: ['HOME', 'BACK', 'ENTER', 'VOLUME_UP', 'VOLUME_DOWN', 'POWER', 'MENU', 'RECENT'] },
          },
          required: ['key'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'open_app',
        description: 'Launch an application by package name',
        parameters: {
          type: 'object',
          properties: {
            package: { type: 'string', description: 'Android package name or iOS bundle ID' },
          },
          required: ['package'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1500,
      },
      {
        name: 'close_app',
        description: 'Force-close an application by package name',
        parameters: {
          type: 'object',
          properties: {
            package: { type: 'string', description: 'Android package name or iOS bundle ID' },
          },
          required: ['package'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'list_apps',
        description: 'List all installed applications on the device',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'install_app',
        description: 'Install an APK on the device',
        parameters: {
          type: 'object',
          properties: {
            apk_path: { type: 'string', description: 'Path to APK file' },
          },
          required: ['apk_path'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 5000,
      },
      {
        name: 'uninstall_app',
        description: 'Uninstall an application by package name',
        parameters: {
          type: 'object',
          properties: {
            package: { type: 'string', description: 'Package name to uninstall' },
          },
          required: ['package'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 2000,
      },
      {
        name: 'pull_file',
        description: 'Copy a file from the phone to local storage',
        parameters: {
          type: 'object',
          properties: {
            remote: { type: 'string', description: 'Remote file path on device' },
            local: { type: 'string', description: 'Local destination path' },
          },
          required: ['remote', 'local'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'push_file',
        description: 'Copy a file from local storage to the phone',
        parameters: {
          type: 'object',
          properties: {
            local: { type: 'string', description: 'Local source file path' },
            remote: { type: 'string', description: 'Remote destination path on device' },
          },
          required: ['local', 'remote'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'get_location',
        description: 'Get the device GPS location',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'set_location',
        description: 'Set a mock GPS location on the device',
        parameters: {
          type: 'object',
          properties: {
            lat: { type: 'number', description: 'Latitude', minimum: -90, maximum: 90 },
            lng: { type: 'number', description: 'Longitude', minimum: -180, maximum: 180 },
          },
          required: ['lat', 'lng'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'take_phone_photo',
        description: 'Take a photo using the phone camera',
        parameters: {
          type: 'object',
          properties: {
            camera: { type: 'string', description: 'Camera to use', enum: ['front', 'rear'], default: 'rear' },
          },
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'get_notifications',
        description: 'Read current notifications on the device',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'read_screen',
        description: 'OCR the screen content and return text',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'send_intent',
        description: 'Send an Android intent with action and extras',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', description: 'Intent action string' },
            extras: { type: 'object', description: 'Intent extras key-value pairs' },
          },
          required: ['action'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'toggle_wifi',
        description: 'Enable or disable WiFi on the device',
        parameters: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', description: 'true to enable, false to disable' },
          },
          required: ['enabled'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'toggle_bluetooth',
        description: 'Enable or disable Bluetooth on the device',
        parameters: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', description: 'true to enable, false to disable' },
          },
          required: ['enabled'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'get_contacts',
        description: 'Read the contact list from the device',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'send_sms',
        description: 'Send an SMS text message',
        parameters: {
          type: 'object',
          properties: {
            number: { type: 'string', description: 'Phone number to send to' },
            message: { type: 'string', description: 'SMS message text' },
          },
          required: ['number', 'message'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 2000,
      },
      {
        name: 'make_call',
        description: 'Make a phone call to a number',
        parameters: {
          type: 'object',
          properties: {
            number: { type: 'string', description: 'Phone number to call' },
          },
          required: ['number'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 3000,
      },
      {
        name: 'screen_mirror',
        description: 'Start or stop screen mirroring via scrcpy',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', description: 'Start or stop mirroring', enum: ['start', 'stop'] },
          },
          required: ['action'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    this.eStopped = true;
    this.state.mirroringActive = false;
    return {
      success: true,
      data: { allOperationsStopped: true, mirroringStopped: true },
      message: 'EMERGENCY STOP — All phone operations halted',
      latencyMs: Date.now() - Date.now(), // ~0ms, must be < 100ms
      timestamp: Date.now(),
      warnings: [],
      nextSuggestedActions: [],
    };
  }

  async calibrate(): Promise<ActionResult> {
    const startTime = Date.now();
    return makeResult(
      true,
      { calibrated: true, method: 'adb_device_reset' },
      'Phone device connection recalibrated',
      startTime,
    );
  }

  async getHealth(): Promise<Record<string, unknown>> {
    return {
      adbConnection: this.state.connected ? 'healthy' : 'disconnected',
      batteryLevel: this.state.battery,
      screenOn: this.state.screenOn,
      wifi: this.state.wifiEnabled,
      bluetooth: this.state.bluetoothEnabled,
      currentApp: this.state.currentApp,
      eStopped: this.eStopped,
      initialized: this.initialized,
    };
  }

  // ─── Action Implementations ──────────────────────────────────────

  private requireConnected(startTime: number): ActionResult | null {
    if (!this.state.connected) {
      return failResult('No device connected. Use connect_device first.', startTime);
    }
    return null;
  }

  private detectDevices(startTime: number): ActionResult {
    const devices = [
      {
        id: 'R5CR70HHHZR',
        model: 'Google Pixel 7 Pro',
        os: 'Android 14',
        state: 'device',
      },
      {
        id: '1A2B3C4D5E6F',
        model: 'Samsung Galaxy S24 Ultra',
        os: 'Android 14',
        state: 'device',
      },
    ];
    return makeResult(
      true,
      { devices, count: devices.length },
      `${devices.length} devices detected`,
      startTime,
      [],
      ['connect_device'],
    );
  }

  private connectDevice(params: Record<string, unknown>, startTime: number): ActionResult {
    const deviceId = (params.device_id as string) || '';
    if (!deviceId) {
      return failResult('device_id parameter is required', startTime);
    }
    this.state.connected = true;
    this.state.deviceId = deviceId;
    this.state.screenOn = true;
    this.state.battery = randInt(60, 95);
    this.eStopped = false;
    return makeResult(
      true,
      {
        deviceId,
        model: 'Google Pixel 7 Pro',
        os: 'Android 14',
        screenOn: true,
        battery: this.state.battery,
      },
      `Connected to device ${deviceId}`,
      startTime,
      [],
      ['screenshot', 'list_apps', 'get_location'],
    );
  }

  private screenshot(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    if (!this.state.screenOn) {
      return makeResult(
        false,
        {},
        'Screen is off. Press POWER key first.',
        startTime,
        ['Screen is currently off'],
      );
    }

    return makeResult(
      true,
      {
        fileUrl: `/screenshots/screen_${Date.now()}.png`,
        resolution: '1080x2400',
        format: 'png',
        sizeKb: randInt(200, 800),
      },
      'Screenshot captured',
      startTime,
      [],
      ['read_screen', 'tap'],
    );
  }

  private screenRecord(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const duration = Math.min(Math.max(Number(params.duration) || 10, 1), 180);
    return makeResult(
      true,
      {
        fileUrl: `/recordings/screen_${Date.now()}.mp4`,
        duration,
        resolution: '1080x2400',
        format: 'mp4',
        sizeMb: randFloat(0.5, duration * 0.8, 1),
      },
      `Recording ${duration}s of screen`,
      startTime,
      [],
      ['screenshot'],
    );
  }

  private tap(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const x = Number(params.x);
    const y = Number(params.y);
    if (isNaN(x) || isNaN(y)) {
      return failResult('x and y coordinates are required numbers', startTime);
    }
    if (x < 0 || x > 2400 || y < 0 || y > 1080) {
      return makeResult(
        false,
        { x, y },
        'Coordinates out of screen bounds (0-2400 x, 0-1080 y)',
        startTime,
        ['Coordinates may be out of screen area'],
      );
    }

    return makeResult(
      true,
      { x, y, tapped: true },
      `Tapped at (${x}, ${y})`,
      startTime,
      [],
      ['screenshot', 'tap'],
    );
  }

  private swipe(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const x1 = Number(params.x1) || 0;
    const y1 = Number(params.y1) || 0;
    const x2 = Number(params.x2) || 0;
    const y2 = Number(params.y2) || 0;
    const duration = Math.max(Number(params.duration) || 300, 50);

    return makeResult(
      true,
      { x1, y1, x2, y2, duration, swiped: true },
      `Swiped from (${x1}, ${y1}) to (${x2}, ${y2}) in ${duration}ms`,
      startTime,
      [],
      ['tap', 'screenshot'],
    );
  }

  private typeText(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const text = (params.text as string) || '';
    if (!text) {
      return failResult('text parameter is required', startTime);
    }

    return makeResult(
      true,
      { text, characterCount: text.length, typed: true },
      `Typed "${text.substring(0, 50)}${text.length > 50 ? '...' : ''}"`,
      startTime,
      [],
      ['press_key', 'screenshot'],
    );
  }

  private pressKey(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const validKeys = ['HOME', 'BACK', 'ENTER', 'VOLUME_UP', 'VOLUME_DOWN', 'POWER', 'MENU', 'RECENT'];
    const key = (params.key as string) || '';
    if (!validKeys.includes(key)) {
      return failResult(`Invalid key: ${key}. Valid keys: ${validKeys.join(', ')}`, startTime);
    }

    if (key === 'POWER') {
      this.state.screenOn = !this.state.screenOn;
    }
    if (key === 'HOME') {
      this.state.currentApp = 'com.android.launcher';
    }

    return makeResult(
      true,
      { key, pressed: true, screenOn: this.state.screenOn },
      `Pressed ${key}`,
      startTime,
      [],
      ['screenshot'],
    );
  }

  private openApp(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const pkg = (params.package as string) || '';
    if (!pkg) {
      return failResult('package parameter is required', startTime);
    }

    this.state.currentApp = pkg;
    return makeResult(
      true,
      { package: pkg, opened: true, screenOn: this.state.screenOn },
      `Opened ${pkg}`,
      startTime,
      [],
      ['screenshot', 'tap', 'read_screen'],
    );
  }

  private closeApp(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const pkg = (params.package as string) || '';
    if (!pkg) {
      return failResult('package parameter is required', startTime);
    }

    if (this.state.currentApp === pkg) {
      this.state.currentApp = 'com.android.launcher';
    }
    return makeResult(
      true,
      { package: pkg, closed: true },
      `Closed ${pkg}`,
      startTime,
      [],
      ['list_apps', 'open_app'],
    );
  }

  private listApps(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    return makeResult(
      true,
      { apps: this.state.installedApps, count: this.state.installedApps.length },
      `${this.state.installedApps.length} apps installed`,
      startTime,
      [],
      ['open_app', 'uninstall_app'],
    );
  }

  private installApp(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const apkPath = (params.apk_path as string) || '';
    if (!apkPath) {
      return failResult('apk_path parameter is required', startTime);
    }

    const fakePkg = `com.installed.app${randInt(100, 999)}`;
    this.state.installedApps.push(fakePkg);
    return makeResult(
      true,
      { apkPath, installed: true, package: fakePkg },
      `Installed APK from ${apkPath}`,
      startTime,
      [],
      ['open_app', 'list_apps'],
    );
  }

  private uninstallApp(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const pkg = (params.package as string) || '';
    if (!pkg) {
      return failResult('package parameter is required', startTime);
    }

    const idx = this.state.installedApps.indexOf(pkg);
    if (idx === -1) {
      return failResult(`Package not found: ${pkg}`, startTime);
    }
    this.state.installedApps.splice(idx, 1);
    if (this.state.currentApp === pkg) {
      this.state.currentApp = 'com.android.launcher';
    }
    return makeResult(
      true,
      { package: pkg, uninstalled: true },
      `Uninstalled ${pkg}`,
      startTime,
      [],
      ['list_apps'],
    );
  }

  private pullFile(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const remote = (params.remote as string) || '';
    const local = (params.local as string) || '';
    if (!remote || !local) {
      return failResult('remote and local parameters are required', startTime);
    }

    return makeResult(
      true,
      { remote, local, transferred: true, sizeKb: randInt(10, 50000) },
      `Pulled ${remote} → ${local}`,
      startTime,
      [],
      ['push_file'],
    );
  }

  private pushFile(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const local = (params.local as string) || '';
    const remote = (params.remote as string) || '';
    if (!local || !remote) {
      return failResult('local and remote parameters are required', startTime);
    }

    return makeResult(
      true,
      { local, remote, transferred: true },
      `Pushed ${local} → ${remote}`,
      startTime,
      [],
      ['pull_file'],
    );
  }

  private getLocation(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    // Add small random drift for realism
    const lat = this.state.location.lat + randFloat(-0.001, 0.001, 6);
    const lng = this.state.location.lng + randFloat(-0.001, 0.001, 6);
    this.state.location = { lat, lng };

    return makeResult(
      true,
      { lat, lng, accuracy: `${randFloat(3, 20, 1)}m`, altitude: `${randFloat(-10, 50, 1)}m`, provider: 'gps' },
      `Location: ${lat}, ${lng}`,
      startTime,
      [],
      ['set_location', 'take_phone_photo'],
    );
  }

  private setLocation(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const lat = Number(params.lat);
    const lng = Number(params.lng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return failResult('Valid lat (-90 to 90) and lng (-180 to 180) are required', startTime);
    }

    this.state.location = { lat, lng };
    return makeResult(
      true,
      { lat, lng, mockSet: true },
      `Mock location set to ${lat}, ${lng}`,
      startTime,
      [],
      ['get_location'],
    );
  }

  private takePhonePhoto(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    return makeResult(
      true,
      {
        fileUrl: `/captures/phone_rear_${Date.now()}.jpg`,
        camera: 'rear',
        resolution: '4032x3024',
        format: 'jpeg',
        sizeKb: randInt(2000, 6000),
      },
      'Photo taken with rear camera',
      startTime,
      [],
      ['screenshot', 'pull_file'],
    );
  }

  private getNotifications(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    return makeResult(
      true,
      { notifications: this.state.notifications, count: this.state.notifications.length },
      `${this.state.notifications.length} notifications`,
      startTime,
      [],
      ['send_sms', 'read_screen'],
    );
  }

  private readScreen(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    if (!this.state.screenOn) {
      return makeResult(
        false,
        {},
        'Screen is off. Cannot OCR.',
        startTime,
        ['Screen is currently off'],
      );
    }

    const appLabel = this.state.currentApp === 'com.android.launcher'
      ? 'Home Screen'
      : this.state.currentApp;

    return makeResult(
      true,
      {
        text: `${appLabel} — ${new Date().toLocaleTimeString()} — Battery ${this.state.battery}% — WiFi ${this.state.wifiEnabled ? 'On' : 'Off'}`,
        elements: randInt(8, 25),
        confidence: randFloat(0.88, 0.99),
        currentApp: this.state.currentApp,
      },
      'Screen read via OCR',
      startTime,
      [],
      ['tap', 'screenshot'],
    );
  }

  private sendIntent(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const action = (params.action as string) || '';
    if (!action) {
      return failResult('action parameter is required', startTime);
    }

    return makeResult(
      true,
      { action, extras: params.extras || {}, sent: true },
      `Intent ${action} sent`,
      startTime,
      [],
      ['screenshot'],
    );
  }

  private toggleWifi(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const enabled = params.enabled as boolean;
    this.state.wifiEnabled = typeof enabled === 'boolean' ? enabled : !this.state.wifiEnabled;

    return makeResult(
      true,
      { enabled: this.state.wifiEnabled },
      `WiFi ${this.state.wifiEnabled ? 'enabled' : 'disabled'}`,
      startTime,
      this.state.wifiEnabled ? [] : ['WiFi disabled — some actions may not work'],
      ['toggle_bluetooth', 'get_location'],
    );
  }

  private toggleBluetooth(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const enabled = params.enabled as boolean;
    this.state.bluetoothEnabled = typeof enabled === 'boolean' ? enabled : !this.state.bluetoothEnabled;

    return makeResult(
      true,
      { enabled: this.state.bluetoothEnabled },
      `Bluetooth ${this.state.bluetoothEnabled ? 'enabled' : 'disabled'}`,
      startTime,
      [],
      ['toggle_wifi'],
    );
  }

  private getContacts(startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    return makeResult(
      true,
      { contacts: this.state.contacts, count: this.state.contacts.length },
      `${this.state.contacts.length} contacts retrieved`,
      startTime,
      [],
      ['send_sms', 'make_call'],
    );
  }

  private sendSms(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const number = (params.number as string) || '';
    const message = (params.message as string) || '';
    if (!number || !message) {
      return failResult('number and message parameters are required', startTime);
    }

    return makeResult(
      true,
      { number, messageLength: message.length, sent: true },
      `SMS sent to ${number}`,
      startTime,
      ['SMS was sent — real communication attempted'],
      ['screenshot'],
    );
  }

  private makeCall(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const number = (params.number as string) || '';
    if (!number) {
      return failResult('number parameter is required', startTime);
    }

    return makeResult(
      true,
      { number, calling: true },
      `Calling ${number}`,
      startTime,
      ['Phone call was initiated — real communication attempted'],
      [],
    );
  }

  private screenMirror(params: Record<string, unknown>, startTime: number): ActionResult {
    const err = this.requireConnected(startTime);
    if (err) return err;

    const action = (params.action as string) || '';
    if (action === 'start') {
      this.state.mirroringActive = true;
      return makeResult(
        true,
        { streamUrl: `/stream/phone_mirror_${Date.now()}`, active: true, protocol: 'scrcpy' },
        'Screen mirroring started',
        startTime,
        [],
        ['screenshot', 'tap'],
      );
    }
    if (action === 'stop') {
      this.state.mirroringActive = false;
      return makeResult(
        true,
        { active: false },
        'Screen mirroring stopped',
        startTime,
        [],
        [],
      );
    }
    return failResult(`Invalid mirror action: ${action}. Use 'start' or 'stop'.`, startTime);
  }
}
