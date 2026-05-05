/**
 * AI Hardware Orchestrator — Hardware Abstraction Layer Types
 * Based on PDF Specification v2.0 Section 2-3
 */

// ─── Device Capabilities ───────────────────────────────────────────────
export enum DeviceCapability {
  MOVEMENT = 'movement',
  MANIPULATION = 'manipulation',
  VISION = 'vision',
  AUDIO = 'audio',
  PRINTING = 'printing',
  SENSING = 'sensing',
  COMMUNICATION = 'communication',
  MANUFACTURING = 'manufacturing',
  LOCOMOTION = 'locomotion',
  CUSTOM = 'custom',
}

// ─── Transport Priority ────────────────────────────────────────────────
export type TransportPriority = 'emergency' | 'critical' | 'fast' | 'normal';

// ─── Device Info ───────────────────────────────────────────────────────
export interface DeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  deviceClass: string; // humanoid, drone, printer_3d, camera, phone, iot, arm, cnc, laser, agv, sensor
  capabilities: DeviceCapability[];
  connectionType: string; // usb, wifi, bluetooth, serial, ethernet, can_bus
  firmwareVersion: string;
  hardwareVersion: string;
  serialNumber: string;
  maxUpdateRateHz: number;
  safetyCritical: boolean;
  supportedActions: string[];
  metadata: Record<string, unknown>;
}

// ─── Action Result ─────────────────────────────────────────────────────
export interface ActionResult {
  success: boolean;
  data: Record<string, unknown>;
  message: string;
  latencyMs: number;
  timestamp: number;
  warnings: string[];
  nextSuggestedActions: string[];
}

// ─── Device State ──────────────────────────────────────────────────────
export interface DeviceState {
  deviceId: string;
  timestamp: number;
  isConnected: boolean;
  isBusy: boolean;
  errorState: string | null;
  batteryLevel: number | null;
  temperature: number | null;
  position: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number } | null;
  velocity: { vx: number; vy: number; vz: number; vroll: number; vpitch: number; vyaw: number } | null;
  customState: Record<string, unknown>;
}

// ─── Action Schema ─────────────────────────────────────────────────────
export interface ActionSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
  safetyLevel: 'safe' | 'caution' | 'dangerous';
  requiresConfirmation: boolean;
  estimatedDurationMs: number;
}

// ─── Hardware Plugin Interface ─────────────────────────────────────────
export interface HardwarePlugin {
  /** Initialize device connection. Called once when plugin is loaded */
  initialize(config: Record<string, unknown>): Promise<boolean>;
  /** Clean shutdown — disconnect safely. MUST leave hardware in safe state */
  shutdown(): Promise<void>;
  /** Return complete device information */
  getDeviceInfo(): DeviceInfo;
  /** Return current device state */
  getState(): Promise<DeviceState>;
  /** Execute a named action with parameters. PRIMARY control interface */
  executeAction(action: string, params: Record<string, unknown>): Promise<ActionResult>;
  /** Return list of all available actions with their schemas */
  getAvailableActions(): ActionSchema[];
  /** IMMEDIATELY stop all operations. Must complete within 100ms */
  emergencyStop(): Promise<ActionResult>;
  /** Optional: Run calibration sequence */
  calibrate?(): Promise<ActionResult>;
  /** Optional: Return detailed health metrics */
  getHealth?(): Promise<Record<string, unknown>>;
}

// ─── Plugin Registry Entry ─────────────────────────────────────────────
export interface PluginRegistryEntry {
  name: string;
  module: string;
  className: string;
  deviceType: string;
  detectRules: {
    protocol?: string;
    usbVendorId?: string;
    usbProductId?: string;
    networkPort?: number;
    networkMdns?: string;
    serialBaud?: number;
    udpPort?: number;
  };
  priority: number;
}

// ─── Device Connection Info ────────────────────────────────────────────
export interface DetectedDevice {
  id: string;
  name: string;
  type: string;
  connection: string;
  port?: string;
  vendorId?: string;
  productId?: string;
  matchedPlugin?: string;
  metadata: Record<string, unknown>;
}

// ─── Transport Message ─────────────────────────────────────────────────
export interface TransportMessage {
  deviceId: string;
  action: string;
  params: Record<string, unknown>;
  priority: TransportPriority;
  timestamp: number;
  callback?: (result: ActionResult) => void;
}

// ─── Workflow Types ────────────────────────────────────────────────────
export type WorkflowPattern = 'sequential' | 'parallel' | 'conditional' | 'loop' | 'human_in_the_loop' | 'error_recovery';

export interface WorkflowPlan {
  pattern: WorkflowPattern;
  steps: WorkflowStepPlan[];
  timeout?: number;
  rollbackOnFailure?: boolean;
}

export interface WorkflowStepPlan {
  id: string;
  name: string;
  deviceId?: string;
  action: string;
  params: Record<string, unknown>;
  dependsOn?: string[];
  condition?: string;
  retryCount?: number;
  timeout?: number;
}

// ─── Safety Types ──────────────────────────────────────────────────────
export interface SafetyRule {
  deviceType: string;
  rule: string;
  value: string | number | boolean;
  category: string;
  enforcement: 'block' | 'warn' | 'log';
}

export interface SafetyCheckResult {
  allowed: boolean;
  warnings: string[];
  blockedReasons: string[];
  requiresConfirmation: boolean;
}

// ─── Latency Budget ────────────────────────────────────────────────────
export interface LatencyBudget {
  operationType: string;
  targetMs: number;
  maxMs: number;
}
