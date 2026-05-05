/**
 * IoT & Smart Home Plugin (Home Assistant)
 * Protocol: Home Assistant REST/WebSocket API
 * Controls smart home devices via Home Assistant.
 * Full simulation mode with realistic entity state tracking.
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
interface IoTEntity {
  id: string;
  name: string;
  type: string; // light, switch, climate, camera, media_player, sensor, binary_sensor
  state: string;
  attributes: Record<string, unknown>;
}

interface AutomationEntry {
  id: string;
  name: string;
  trigger: Record<string, unknown>;
  conditions: Record<string, unknown>[];
  actions: Record<string, unknown>;
  enabled: boolean;
}

interface IoTInternalState {
  connected: boolean;
  entities: IoTEntity[];
  automations: AutomationEntry[];
}

// ─── Plugin Class ─────────────────────────────────────────────────────
export class HomeAssistantPlugin implements HardwarePlugin {
  private state: IoTInternalState;
  private initialized = false;
  private eStopped = false;

  constructor() {
    this.state = {
      connected: false,
      entities: [
        { id: 'light.living_room', name: 'Living Room Light', type: 'light', state: 'off', attributes: { brightness: 0, color_temp: 370, friendly_name: 'Living Room Light' } },
        { id: 'light.bedroom', name: 'Bedroom Light', type: 'light', state: 'on', attributes: { brightness: 180, rgb_color: [255, 200, 150], friendly_name: 'Bedroom Light' } },
        { id: 'light.kitchen', name: 'Kitchen Light', type: 'light', state: 'on', attributes: { brightness: 255, color_temp: 300, friendly_name: 'Kitchen Light' } },
        { id: 'switch.coffee_maker', name: 'Coffee Maker', type: 'switch', state: 'off', attributes: { friendly_name: 'Coffee Maker' } },
        { id: 'switch.smart_plug_1', name: 'Smart Plug (TV)', type: 'switch', state: 'on', attributes: { friendly_name: 'Smart Plug (TV)', power: 85 } },
        { id: 'climate.thermostat', name: 'Thermostat', type: 'climate', state: 'cool', attributes: { temperature: 22, current_temperature: 23.5, hvac_modes: ['off', 'cool', 'heat', 'auto'], friendly_name: 'Thermostat' } },
        { id: 'camera.front_door', name: 'Front Door Camera', type: 'camera', state: 'idle', attributes: { friendly_name: 'Front Door Camera', model: 'Ring Pro' } },
        { id: 'camera.backyard', name: 'Backyard Camera', type: 'camera', state: 'idle', attributes: { friendly_name: 'Backyard Camera', model: 'Wyze v3' } },
        { id: 'media_player.living_room', name: 'Living Room Speaker', type: 'media_player', state: 'idle', attributes: { friendly_name: 'Living Room Speaker', volume_level: 0.4 } },
        { id: 'sensor.temperature_living', name: 'Living Room Temperature', type: 'sensor', state: '23.5', attributes: { unit_of_measurement: '°C', device_class: 'temperature', friendly_name: 'Living Room Temperature' } },
        { id: 'sensor.humidity_living', name: 'Living Room Humidity', type: 'sensor', state: '45', attributes: { unit_of_measurement: '%', device_class: 'humidity', friendly_name: 'Living Room Humidity' } },
        { id: 'sensor.energy_meter', name: 'Energy Meter', type: 'sensor', state: '1245.6', attributes: { unit_of_measurement: 'kWh', device_class: 'energy', friendly_name: 'Energy Meter' } },
        { id: 'binary_sensor.front_door', name: 'Front Door', type: 'binary_sensor', state: 'off', attributes: { device_class: 'door', friendly_name: 'Front Door' } },
        { id: 'binary_sensor.motion_hallway', name: 'Hallway Motion', type: 'binary_sensor', state: 'off', attributes: { device_class: 'motion', friendly_name: 'Hallway Motion' } },
      ],
      automations: [
        {
          id: 'automation.lights_on_sunset',
          name: 'Turn on lights at sunset',
          trigger: { platform: 'sun', event: 'sunset' },
          conditions: [],
          actions: { service: 'light.turn_on', target: { entity_id: 'light.living_room' } },
          enabled: true,
        },
        {
          id: 'automation.thermostat_away',
          name: 'Set thermostat to away when nobody home',
          trigger: { platform: 'state', entity_id: 'group.all_devices', to: 'not_home' },
          conditions: [],
          actions: { service: 'climate.set_temperature', data: { temperature: 18 } },
          enabled: true,
        },
      ],
    };
  }

  // ─── HardwarePlugin Interface ────────────────────────────────────

  async initialize(_config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;
    this.eStopped = false;
    this.state.connected = true;
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    this.state.connected = false;
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: 'ha-instance-001',
      name: 'IoT & Smart Home (Home Assistant)',
      manufacturer: 'Home Assistant',
      model: 'Home Assistant Core',
      deviceClass: 'iot',
      capabilities: [DC.SENSING, DC.CUSTOM],
      connectionType: 'wifi',
      firmwareVersion: '2024.1.0',
      hardwareVersion: 'core-2024.1',
      serialNumber: 'HA-SIM-001',
      maxUpdateRateHz: 1,
      safetyCritical: false,
      supportedActions: [
        'discover_devices', 'turn_on', 'turn_off', 'toggle', 'set_brightness',
        'set_color', 'set_temperature', 'get_state', 'call_service',
        'create_automation', 'get_history', 'get_camera_snapshot',
        'play_media', 'send_notification',
      ],
      metadata: { protocol: 'homeassistant', simulationCapable: true },
    };
  }

  async getState(): Promise<DeviceState> {
    const onCount = this.state.entities.filter(e => e.state === 'on' || e.state === 'cool' || e.state === 'heat').length;
    return {
      deviceId: 'ha-instance-001',
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: false,
      errorState: this.eStopped ? 'EMERGENCY STOP' : null,
      batteryLevel: null,
      temperature: null,
      position: null,
      velocity: null,
      customState: {
        entityCount: this.state.entities.length,
        activeDevices: onCount,
        automationCount: this.state.automations.length,
        automations: this.state.automations.map(a => ({ id: a.id, name: a.name, enabled: a.enabled })),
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
        case 'discover_devices': return this.discoverDevices(startTime);
        case 'turn_on': return this.turnOn(params, startTime);
        case 'turn_off': return this.turnOff(params, startTime);
        case 'toggle': return this.toggle(params, startTime);
        case 'set_brightness': return this.setBrightness(params, startTime);
        case 'set_color': return this.setColor(params, startTime);
        case 'set_temperature': return this.setTemperature(params, startTime);
        case 'get_state': return this.getStateHA(params, startTime);
        case 'call_service': return this.callService(params, startTime);
        case 'create_automation': return this.createAutomation(params, startTime);
        case 'get_history': return this.getHistory(params, startTime);
        case 'get_camera_snapshot': return this.getCameraSnapshot(params, startTime);
        case 'play_media': return this.playMedia(params, startTime);
        case 'send_notification': return this.sendNotification(params, startTime);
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
        name: 'discover_devices',
        description: 'List all IoT entities registered in Home Assistant',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'turn_on',
        description: 'Turn on a device by entity ID',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Entity ID (e.g. light.living_room)' },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'turn_off',
        description: 'Turn off a device by entity ID',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Entity ID (e.g. switch.coffee_maker)' },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'toggle',
        description: 'Toggle a device on/off by entity ID',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Entity ID' },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'set_brightness',
        description: 'Set light brightness (0-255)',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Light entity ID' },
            brightness: { type: 'number', description: 'Brightness value 0-255', minimum: 0, maximum: 255 },
          },
          required: ['entity_id', 'brightness'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 300,
      },
      {
        name: 'set_color',
        description: 'Set light color by name or hex value',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Light entity ID' },
            color: { type: 'string', description: 'Color name (red, blue, etc.) or hex (#FF0000)' },
          },
          required: ['entity_id', 'color'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 300,
      },
      {
        name: 'set_temperature',
        description: 'Set thermostat target temperature',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Climate entity ID', default: 'climate.thermostat' },
            temp: { type: 'number', description: 'Target temperature in °C', minimum: 5, maximum: 35 },
          },
          required: ['temp'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'get_state',
        description: 'Get current state of an entity',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Entity ID' },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 200,
      },
      {
        name: 'call_service',
        description: 'Call any Home Assistant service',
        parameters: {
          type: 'object',
          properties: {
            domain: { type: 'string', description: 'Service domain (e.g. light, switch, climate)' },
            service: { type: 'string', description: 'Service name (e.g. turn_on, toggle)' },
            data: { type: 'object', description: 'Service data payload' },
          },
          required: ['domain', 'service'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'create_automation',
        description: 'Create a new Home Assistant automation',
        parameters: {
          type: 'object',
          properties: {
            trigger: { type: 'object', description: 'Automation trigger configuration' },
            conditions: { type: 'array', description: 'List of condition objects', items: { type: 'object' } },
            actions: { type: 'object', description: 'Automation action configuration' },
          },
          required: ['trigger', 'actions'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'get_history',
        description: 'Get state history for an entity over a time period',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Entity ID' },
            hours: { type: 'number', description: 'Hours of history to retrieve', default: 24, minimum: 1, maximum: 168 },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'get_camera_snapshot',
        description: 'Take a snapshot from a camera entity',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Camera entity ID' },
          },
          required: ['entity_id'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'play_media',
        description: 'Play media on a media player entity',
        parameters: {
          type: 'object',
          properties: {
            entity_id: { type: 'string', description: 'Media player entity ID' },
            media_url: { type: 'string', description: 'URL of media to play' },
          },
          required: ['entity_id', 'media_url'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'send_notification',
        description: 'Send a notification to targets',
        parameters: {
          type: 'object',
          properties: {
            message: { type: 'string', description: 'Notification message text' },
            target: { type: 'string', description: 'Notification target (e.g. mobile_app_phone)' },
          },
          required: ['message'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    this.eStopped = true;
    // Turn off all lights and switches
    for (const entity of this.state.entities) {
      if (entity.type === 'light' || entity.type === 'switch') {
        entity.state = 'off';
      }
    }
    return {
      success: true,
      data: { allDevicesOff: true, entitiesAffected: this.state.entities.filter(e => e.type === 'light' || e.type === 'switch').length },
      message: 'EMERGENCY STOP — All lights and switches turned off',
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: ['All controllable devices have been turned off'],
      nextSuggestedActions: [],
    };
  }

  async getHealth(): Promise<Record<string, unknown>> {
    return {
      haConnected: this.state.connected,
      entityCount: this.state.entities.length,
      automationCount: this.state.automations.length,
      activeDevices: this.state.entities.filter(e => e.state === 'on' || e.state === 'cool' || e.state === 'heat').length,
      eStopped: this.eStopped,
      initialized: this.initialized,
    };
  }

  // ─── Action Implementations ──────────────────────────────────────

  private findEntity(id: string): IoTEntity | undefined {
    return this.state.entities.find(e => e.id === id);
  }

  private discoverDevices(startTime: number): ActionResult {
    return makeResult(
      true,
      {
        entities: this.state.entities.map(e => ({
          id: e.id,
          name: e.name,
          type: e.type,
          state: e.state,
        })),
        count: this.state.entities.length,
        automations: this.state.automations.length,
      },
      `Found ${this.state.entities.length} entities and ${this.state.automations.length} automations`,
      startTime,
      [],
      ['turn_on', 'get_state', 'create_automation'],
    );
  }

  private turnOn(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);

    if (entity.type === 'binary_sensor' || entity.type === 'sensor') {
      return makeResult(
        false,
        { entity_id: id, type: entity.type },
        `Cannot turn on entity of type ${entity.type}`,
        startTime,
        [`Entity type '${entity.type}' does not support turn_on`],
      );
    }

    entity.state = entity.type === 'climate' ? 'cool' : 'on';
    return makeResult(
      true,
      { entity_id: id, state: entity.state, friendly_name: entity.name },
      `${entity.name} turned on`,
      startTime,
      [],
      ['turn_off', 'toggle'],
    );
  }

  private turnOff(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);

    if (entity.type === 'binary_sensor' || entity.type === 'sensor') {
      return makeResult(
        false,
        { entity_id: id, type: entity.type },
        `Cannot turn off entity of type ${entity.type}`,
        startTime,
        [`Entity type '${entity.type}' does not support turn_off`],
      );
    }

    entity.state = entity.type === 'climate' ? 'off' : 'off';
    return makeResult(
      true,
      { entity_id: id, state: entity.state, friendly_name: entity.name },
      `${entity.name} turned off`,
      startTime,
      [],
      ['turn_on', 'toggle'],
    );
  }

  private toggle(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);

    if (entity.type === 'binary_sensor' || entity.type === 'sensor') {
      return makeResult(
        false,
        { entity_id: id, type: entity.type },
        `Cannot toggle entity of type ${entity.type}`,
        startTime,
        [`Entity type '${entity.type}' does not support toggle`],
      );
    }

    if (entity.type === 'light' || entity.type === 'switch') {
      entity.state = entity.state === 'on' ? 'off' : 'on';
    } else if (entity.type === 'climate') {
      entity.state = entity.state === 'off' ? 'cool' : 'off';
    } else {
      entity.state = entity.state === 'idle' ? 'playing' : 'idle';
    }

    return makeResult(
      true,
      { entity_id: id, state: entity.state, friendly_name: entity.name },
      `${entity.name} toggled to ${entity.state}`,
      startTime,
      [],
      ['turn_on', 'turn_off'],
    );
  }

  private setBrightness(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    const brightness = Number(params.brightness);
    if (!id) return failResult('entity_id is required', startTime);
    if (isNaN(brightness) || brightness < 0 || brightness > 255) {
      return failResult('brightness must be a number between 0 and 255', startTime);
    }

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);
    if (entity.type !== 'light') {
      return makeResult(false, { entity_id: id, type: entity.type }, `set_brightness only works on lights`, startTime, [`Entity type '${entity.type}' does not support brightness`]);
    }

    entity.state = brightness > 0 ? 'on' : 'off';
    entity.attributes = { ...entity.attributes, brightness };
    return makeResult(
      true,
      { entity_id: id, brightness, state: entity.state, friendly_name: entity.name },
      `${entity.name} brightness set to ${brightness}/255`,
      startTime,
      [],
      ['set_color', 'turn_off'],
    );
  }

  private setColor(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    const color = (params.color as string) || '';
    if (!id) return failResult('entity_id is required', startTime);
    if (!color) return failResult('color is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);
    if (entity.type !== 'light') {
      return makeResult(false, { entity_id: id, type: entity.type }, `set_color only works on lights`, startTime, [`Entity type '${entity.type}' does not support color`]);
    }

    entity.state = 'on';
    const colorMap: Record<string, number[]> = {
      red: [255, 0, 0], blue: [0, 0, 255], green: [0, 255, 0],
      white: [255, 255, 255], yellow: [255, 255, 0], purple: [128, 0, 128],
      orange: [255, 165, 0], pink: [255, 192, 203],
    };
    const rgb = colorMap[color.toLowerCase()] || [255, 255, 255];
    entity.attributes = { ...entity.attributes, rgb_color: rgb };

    return makeResult(
      true,
      { entity_id: id, color, rgb_color: rgb, state: 'on', friendly_name: entity.name },
      `${entity.name} color set to ${color}`,
      startTime,
      [],
      ['set_brightness'],
    );
  }

  private setTemperature(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || 'climate.thermostat';
    const temp = Number(params.temp);
    if (isNaN(temp) || temp < 5 || temp > 35) {
      return failResult('temp must be a number between 5 and 35°C', startTime);
    }

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);
    if (entity.type !== 'climate') {
      return makeResult(false, { entity_id: id, type: entity.type }, `set_temperature only works on climate entities`, startTime, [`Entity type '${entity.type}' does not support temperature`]);
    }

    const currentTemp = Number(entity.attributes.current_temperature) || 22;
    entity.attributes = { ...entity.attributes, temperature: temp };
    entity.state = temp > currentTemp ? 'heat' : 'cool';

    return makeResult(
      true,
      { entity_id: id, temperature: temp, unit: '°C', hvac_action: entity.state, current_temperature: currentTemp, friendly_name: entity.name },
      `${entity.name} set to ${temp}°C (currently ${currentTemp}°C)`,
      startTime,
      [],
      ['get_state'],
    );
  }

  private getStateHA(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);

    return makeResult(
      true,
      { entity_id: id, state: entity.state, attributes: { ...entity.attributes }, friendly_name: entity.name },
      `${entity.name}: ${entity.state}`,
      startTime,
      [],
      ['turn_on', 'turn_off', 'toggle'],
    );
  }

  private callService(params: Record<string, unknown>, startTime: number): ActionResult {
    const domain = (params.domain as string) || '';
    const service = (params.service as string) || '';
    if (!domain || !service) {
      return failResult('domain and service are required', startTime);
    }

    return makeResult(
      true,
      { domain, service, data: params.data || {}, executed: true },
      `Service ${domain}.${service} called`,
      startTime,
      [],
      ['get_state'],
    );
  }

  private createAutomation(params: Record<string, unknown>, startTime: number): ActionResult {
    const trigger = params.trigger as Record<string, unknown>;
    const actions = params.actions as Record<string, unknown>;
    const conditions = (params.conditions as Record<string, unknown>[]) || [];

    if (!trigger || !actions) {
      return failResult('trigger and actions are required', startTime);
    }

    const automationId = `automation_${Date.now()}`;
    const newAutomation: AutomationEntry = {
      id: automationId,
      name: `Automation ${this.state.automations.length + 1}`,
      trigger,
      conditions,
      actions,
      enabled: true,
    };
    this.state.automations.push(newAutomation);

    return makeResult(
      true,
      { automationId, enabled: true, trigger, conditions, actions },
      `Automation created: ${newAutomation.name}`,
      startTime,
      [],
      ['discover_devices', 'get_state'],
    );
  }

  private getHistory(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    const hours = Math.min(Math.max(Number(params.hours) || 24, 1), 168);
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);

    // Generate realistic historical data
    const pointsPerHour = 4; // Every 15 minutes
    const totalPoints = hours * pointsPerHour;
    const isNumeric = !isNaN(Number(entity.state));

    const history = Array.from({ length: Math.min(totalPoints, 100) }, (_, i) => {
      const time = new Date(Date.now() - (totalPoints - i) * (3600000 / pointsPerHour));
      if (isNumeric) {
        const base = Number(entity.state);
        const variance = base * 0.05;
        return {
          timestamp: time.toISOString(),
          state: String(randFloat(base - variance, base + variance, 1)),
        };
      }
      return {
        timestamp: time.toISOString(),
        state: Math.random() > 0.3 ? entity.state : (entity.state === 'on' ? 'off' : 'on'),
      };
    });

    return makeResult(
      true,
      { entity_id: id, friendly_name: entity.name, hours, points: history.length, history },
      `History for ${entity.name} (${hours}h, ${history.length} points)`,
      startTime,
      [],
      ['get_state'],
    );
  }

  private getCameraSnapshot(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    if (!id) return failResult('entity_id is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);
    if (entity.type !== 'camera') {
      return makeResult(false, { entity_id: id, type: entity.type }, `get_camera_snapshot only works on camera entities`, startTime, [`Entity type '${entity.type}' is not a camera`]);
    }

    return makeResult(
      true,
      {
        entity_id: id,
        friendly_name: entity.name,
        imageUrl: `/snapshots/${id.replace(/\./g, '_')}_${Date.now()}.jpg`,
        resolution: '1920x1080',
        format: 'jpeg',
        sizeKb: randInt(100, 500),
      },
      `Snapshot from ${entity.name}`,
      startTime,
      [],
      ['get_history'],
    );
  }

  private playMedia(params: Record<string, unknown>, startTime: number): ActionResult {
    const id = (params.entity_id as string) || '';
    const mediaUrl = (params.media_url as string) || '';
    if (!id) return failResult('entity_id is required', startTime);
    if (!mediaUrl) return failResult('media_url is required', startTime);

    const entity = this.findEntity(id);
    if (!entity) return failResult(`Entity not found: ${id}`, startTime);
    if (entity.type !== 'media_player') {
      return makeResult(false, { entity_id: id, type: entity.type }, `play_media only works on media_player entities`, startTime, [`Entity type '${entity.type}' is not a media player`]);
    }

    entity.state = 'playing';
    entity.attributes = { ...entity.attributes, media_content_id: mediaUrl };

    return makeResult(
      true,
      { entity_id: id, friendly_name: entity.name, playing: true, media_url: mediaUrl },
      `${entity.name} playing media`,
      startTime,
      [],
      ['get_state'],
    );
  }

  private sendNotification(params: Record<string, unknown>, startTime: number): ActionResult {
    const message = (params.message as string) || '';
    const target = (params.target as string) || 'persistent_notification';
    if (!message) return failResult('message is required', startTime);

    return makeResult(
      true,
      { message, target, sent: true },
      `Notification sent to ${target}`,
      startTime,
      [],
      [],
    );
  }
}
