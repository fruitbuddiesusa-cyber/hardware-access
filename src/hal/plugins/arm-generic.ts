/**
 * Robotic Arm Plugin (Generic)
 * Protocol: Ethernet (UR, Fanuc, ABB, KUKA, etc.)
 * Controls generic 6-DOF robotic arms via standard industrial protocols.
 * Full simulation mode with realistic kinematic state tracking.
 * SAFETY CRITICAL: This device can cause physical harm.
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
interface ArmInternalState {
  connected: boolean;
  jointAngles: number[]; // 6 joints in degrees
  eePosition: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number };
  gripperState: 'open' | 'closed';
  gripperForce: number; // 0-100%
  payload: number; // kg
  homed: boolean;
  speed: number; // % of max speed
  mode: 'idle' | 'moving' | 'gripping' | 'error' | 'estop';
}

// ─── Plugin Class ─────────────────────────────────────────────────────
export class RoboticArmPlugin implements HardwarePlugin {
  private state: ArmInternalState;
  private initialized = false;
  private eStopped = false;

  constructor() {
    this.state = {
      connected: false,
      jointAngles: [0, -90, 90, 0, 90, 0],
      eePosition: { x: 0.5, y: 0.0, z: 0.4, roll: 0, pitch: 0, yaw: 0 },
      gripperState: 'open',
      gripperForce: 0,
      payload: 0,
      homed: false,
      speed: 50,
      mode: 'idle',
    };
  }

  // ─── HardwarePlugin Interface ────────────────────────────────────

  async initialize(_config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;
    this.eStopped = false;
    this.state.connected = true;
    this.state.mode = 'idle';
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    // Safety: Home the arm before shutdown if not in e-stop
    if (!this.eStopped && this.state.connected) {
      this.state.jointAngles = [0, -90, 90, 0, 90, 0];
      this.state.eePosition = { x: 0.5, y: 0.0, z: 0.4, roll: 0, pitch: 0, yaw: 0 };
      this.state.gripperState = 'open';
      this.state.homed = true;
    }
    this.state.connected = false;
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: 'arm-sim-001',
      name: 'Robotic Arm (Generic 6-DOF)',
      manufacturer: 'Generic Industrial',
      model: '6-DOF Simulated Arm',
      deviceClass: 'arm',
      capabilities: [DC.MANIPULATION, DC.MOVEMENT],
      connectionType: 'ethernet',
      firmwareVersion: '1.2.0-sim',
      hardwareVersion: 'rev3.0',
      serialNumber: 'ARM-SIM-6DOF-001',
      maxUpdateRateHz: 100,
      safetyCritical: true,
      supportedActions: [
        'move_to_pose', 'move_joint', 'grip', 'release', 'home',
        'cartesian_path', 'get_end_effector_pose', 'set_payload',
        'emergency_stop',
      ],
      metadata: {
        protocol: 'ethernet',
        simulationCapable: true,
        degreesOfFreedom: 6,
        maxReachMm: 850,
        maxPayloadKg: 5,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    return {
      deviceId: 'arm-sim-001',
      timestamp: Date.now(),
      isConnected: this.state.connected,
      isBusy: this.state.mode === 'moving' || this.state.mode === 'gripping',
      errorState: this.eStopped ? 'EMERGENCY STOP' : (this.state.mode === 'error' ? 'Error state' : null),
      batteryLevel: null,
      temperature: randFloat(28, 42),
      position: {
        x: this.state.eePosition.x,
        y: this.state.eePosition.y,
        z: this.state.eePosition.z,
        roll: this.state.eePosition.roll,
        pitch: this.state.eePosition.pitch,
        yaw: this.state.eePosition.yaw,
      },
      velocity: null,
      customState: {
        jointAngles: [...this.state.jointAngles],
        gripperState: this.state.gripperState,
        gripperForce: this.state.gripperForce,
        payload: this.state.payload,
        homed: this.state.homed,
        speed: this.state.speed,
        mode: this.state.mode,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return failResult('Plugin not initialized', Date.now());
    }
    if (this.eStopped && action !== 'emergency_stop') {
      return failResult('Arm is in EMERGENCY STOP state. Reset required.', Date.now());
    }

    const startTime = Date.now();

    try {
      switch (action) {
        case 'move_to_pose': return this.moveToPose(params, startTime);
        case 'move_joint': return this.moveJoint(params, startTime);
        case 'grip': return this.grip(params, startTime);
        case 'release': return this.release(startTime);
        case 'home': return this.home(startTime);
        case 'cartesian_path': return this.cartesianPath(params, startTime);
        case 'get_end_effector_pose': return this.getEndEffectorPose(startTime);
        case 'set_payload': return this.setPayload(params, startTime);
        case 'emergency_stop': return this.emergencyStopAction(startTime);
        default:
          return failResult(`Unknown action: ${action}`, startTime);
      }
    } catch (error) {
      this.state.mode = 'error';
      return failResult(
        `Action failed: ${error instanceof Error ? error.message : String(error)}`,
        startTime,
        ['Arm entered error state'],
      );
    }
  }

  getAvailableActions(): ActionSchema[] {
    return [
      {
        name: 'move_to_pose',
        description: 'Move end effector to a target 6-DOF pose (x, y, z, roll, pitch, yaw)',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'X position in meters', minimum: -1.0, maximum: 1.0 },
            y: { type: 'number', description: 'Y position in meters', minimum: -1.0, maximum: 1.0 },
            z: { type: 'number', description: 'Z position in meters', minimum: -0.5, maximum: 1.5 },
            roll: { type: 'number', description: 'Roll angle in degrees', minimum: -360, maximum: 360, default: 0 },
            pitch: { type: 'number', description: 'Pitch angle in degrees', minimum: -360, maximum: 360, default: 0 },
            yaw: { type: 'number', description: 'Yaw angle in degrees', minimum: -360, maximum: 360, default: 0 },
          },
          required: ['x', 'y', 'z'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 3000,
      },
      {
        name: 'move_joint',
        description: 'Move specific joints to target angles (6 joints)',
        parameters: {
          type: 'object',
          properties: {
            joint_angles: {
              type: 'array',
              description: 'Array of 6 joint angles in degrees',
              items: { type: 'number', minimum: -360, maximum: 360 },
              minItems: 6,
              maxItems: 6,
            },
          },
          required: ['joint_angles'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 2000,
      },
      {
        name: 'grip',
        description: 'Close gripper with specified force',
        parameters: {
          type: 'object',
          properties: {
            force: { type: 'number', description: 'Grip force percentage (0-100)', minimum: 0, maximum: 100, default: 50 },
          },
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'release',
        description: 'Open gripper and release object',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'home',
        description: 'Move all joints to home (zero) position',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'cartesian_path',
        description: 'Follow a Cartesian path through waypoints',
        parameters: {
          type: 'object',
          properties: {
            waypoints: {
              type: 'array',
              description: 'Array of waypoints with x, y, z coordinates',
              items: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  z: { type: 'number' },
                },
                required: ['x', 'y', 'z'],
              },
              minItems: 1,
            },
          },
          required: ['waypoints'],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 10000,
      },
      {
        name: 'get_end_effector_pose',
        description: 'Get current end effector position and orientation',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
      {
        name: 'set_payload',
        description: 'Set payload weight for dynamic compensation',
        parameters: {
          type: 'object',
          properties: {
            weight: { type: 'number', description: 'Payload weight in kg', minimum: 0, maximum: 5 },
          },
          required: ['weight'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 100,
      },
      {
        name: 'emergency_stop',
        description: 'IMMEDIATELY stop all arm motion. Must complete within 100ms.',
        parameters: {
          type: 'object',
          properties: {},
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
    ];
  }

  async emergencyStop(): Promise<ActionResult> {
    return this.emergencyStopAction(Date.now());
  }

  async calibrate(): Promise<ActionResult> {
    const startTime = Date.now();
    if (this.eStopped) {
      return failResult('Cannot calibrate while in e-stop state', startTime);
    }
    // Simulate homing as calibration
    this.state.jointAngles = [0, -90, 90, 0, 90, 0];
    this.state.eePosition = { x: 0.5, y: 0.0, z: 0.4, roll: 0, pitch: 0, yaw: 0 };
    this.state.homed = true;
    this.state.mode = 'idle';
    return makeResult(
      true,
      { calibrated: true, homed: true, jointAngles: [...this.state.jointAngles] },
      'Arm calibrated and homed',
      startTime,
    );
  }

  async getHealth(): Promise<Record<string, unknown>> {
    return {
      connected: this.state.connected,
      mode: this.state.mode,
      homed: this.state.homed,
      eStopped: this.eStopped,
      jointAngles: [...this.state.jointAngles],
      eePosition: { ...this.state.eePosition },
      gripperState: this.state.gripperState,
      payload: this.state.payload,
      speed: this.state.speed,
      initialized: this.initialized,
      safetyStatus: this.eStopped ? 'EMERGENCY_STOP' : (this.state.mode === 'error' ? 'ERROR' : 'OK'),
    };
  }

  // ─── Action Implementations ──────────────────────────────────────

  private emergencyStopAction(startTime: number): ActionResult {
    this.eStopped = true;
    this.state.mode = 'estop';
    this.state.gripperForce = 0;
    // Arm freezes in place
    return {
      success: true,
      data: {
        allMotionHalted: true,
        jointAngles: [...this.state.jointAngles],
        eePosition: { ...this.state.eePosition },
        gripperFrozen: this.state.gripperState,
      },
      message: 'EMERGENCY STOP — All arm motion halted immediately',
      latencyMs: Date.now() - startTime, // Must be < 100ms
      timestamp: Date.now(),
      warnings: ['Arm is now frozen in place. Use calibrate() to reset.'],
      nextSuggestedActions: ['home'],
    };
  }

  private moveInvalidCheck(x: number, y: number, z: number): string | null {
    // Check workspace boundaries (simplified)
    const reach = Math.sqrt(x * x + y * y + z * z);
    if (reach > 1.0) return `Target out of reach (${reach.toFixed(2)}m > 1.0m max)`;
    if (z < -0.1) return `Z position too low (${z}m < -0.1m) — collision risk`;
    return null;
  }

  private moveToPose(params: Record<string, unknown>, startTime: number): ActionResult {
    const x = Number(params.x);
    const y = Number(params.y);
    const z = Number(params.z);
    const roll = Number(params.roll) || 0;
    const pitch = Number(params.pitch) || 0;
    const yaw = Number(params.yaw) || 0;

    if (isNaN(x) || isNaN(y) || isNaN(z)) {
      return failResult('x, y, z must be valid numbers', startTime);
    }

    const invalidReason = this.moveInvalidCheck(x, y, z);
    if (invalidReason) {
      return makeResult(
        false,
        { x, y, z, roll, pitch, yaw },
        invalidReason,
        startTime,
        [invalidReason],
      );
    }

    // Simulate inverse kinematics solving
    this.state.eePosition = { x, y, z, roll, pitch, yaw };
    // Approximate joint angles from pose (simplified IK simulation)
    this.state.jointAngles = [
      parseFloat((Math.atan2(y, x) * 180 / Math.PI).toFixed(1)),
      parseFloat(((-Math.acos(z / Math.sqrt(x * x + y * y + z * z)) * 180 / Math.PI) - 45).toFixed(1)),
      parseFloat((90 - Math.atan2(z, Math.sqrt(x * x + y * y)) * 180 / Math.PI).toFixed(1)),
      parseFloat(roll.toFixed(1)),
      parseFloat(pitch.toFixed(1)),
      parseFloat(yaw.toFixed(1)),
    ];
    this.state.mode = 'idle';
    this.state.homed = false;

    return makeResult(
      true,
      {
        targetPose: { x, y, z, roll, pitch, yaw },
        reached: true,
        jointAngles: [...this.state.jointAngles],
      },
      `Moved to pose (${x}, ${y}, ${z})`,
      startTime,
      [],
      ['grip', 'get_end_effector_pose', 'move_to_pose'],
    );
  }

  private moveJoint(params: Record<string, unknown>, startTime: number): ActionResult {
    const jointAngles = params.joint_angles as number[];
    if (!Array.isArray(jointAngles) || jointAngles.length !== 6) {
      return failResult('joint_angles must be an array of 6 numbers', startTime);
    }

    // Validate each joint angle
    for (let i = 0; i < 6; i++) {
      if (typeof jointAngles[i] !== 'number' || isNaN(jointAngles[i])) {
        return failResult(`Joint ${i} angle must be a valid number`, startTime);
      }
      if (jointAngles[i] < -360 || jointAngles[i] > 360) {
        return failResult(`Joint ${i} angle ${jointAngles[i]}° exceeds limits (-360° to 360°)`, startTime);
      }
    }

    this.state.jointAngles = [...jointAngles];
    this.state.mode = 'idle';
    this.state.homed = false;

    // Approximate forward kinematics (simplified)
    const j = this.state.jointAngles;
    this.state.eePosition = {
      x: parseFloat((0.5 * Math.cos(j[0] * Math.PI / 180) * Math.cos(j[1] * Math.PI / 180)).toFixed(3)),
      y: parseFloat((0.5 * Math.sin(j[0] * Math.PI / 180) * Math.cos(j[1] * Math.PI / 180)).toFixed(3)),
      z: parseFloat((0.5 * Math.sin(j[1] * Math.PI / 180) + 0.4).toFixed(3)),
      roll: j[3],
      pitch: j[4],
      yaw: j[5],
    };

    return makeResult(
      true,
      {
        jointAngles: [...this.state.jointAngles],
        eePosition: { ...this.state.eePosition },
        reached: true,
      },
      `Joints moved to [${jointAngles.map(a => `${a}°`).join(', ')}]`,
      startTime,
      [],
      ['get_end_effector_pose', 'grip'],
    );
  }

  private grip(params: Record<string, unknown>, startTime: number): ActionResult {
    const force = Math.min(Math.max(Number(params.force) || 50, 0), 100);

    this.state.gripperState = 'closed';
    this.state.gripperForce = force;
    this.state.mode = 'idle';

    const objectDetected = Math.random() > 0.15; // 85% chance of detecting an object

    return makeResult(
      true,
      {
        gripperState: 'closed',
        force,
        objectDetected,
        payload: objectDetected ? this.state.payload + randFloat(0.1, 0.5) : 0,
      },
      `Gripper closed with ${force}% force${objectDetected ? ' — object detected' : ' — no object'}`,
      startTime,
      objectDetected ? [] : ['No object detected in gripper'],
      ['move_to_pose', 'release'],
    );
  }

  private release(startTime: number): ActionResult {
    const wasHolding = this.state.gripperState === 'closed';
    this.state.gripperState = 'open';
    this.state.gripperForce = 0;
    this.state.mode = 'idle';

    return makeResult(
      true,
      { gripperState: 'open', force: 0 },
      `Gripper opened${wasHolding ? ' — object released' : ''}`,
      startTime,
      wasHolding ? ['Object was released'] : [],
      ['grip', 'move_to_pose'],
    );
  }

  private home(startTime: number): ActionResult {
    this.state.jointAngles = [0, -90, 90, 0, 90, 0];
    this.state.eePosition = { x: 0.5, y: 0.0, z: 0.4, roll: 0, pitch: 0, yaw: 0 };
    this.state.gripperState = 'open';
    this.state.gripperForce = 0;
    this.state.homed = true;
    this.state.mode = 'idle';

    return makeResult(
      true,
      {
        homed: true,
        jointAngles: [...this.state.jointAngles],
        eePosition: { ...this.state.eePosition },
        gripperState: 'open',
      },
      'Arm homed to zero position',
      startTime,
      [],
      ['move_to_pose', 'move_joint'],
    );
  }

  private cartesianPath(params: Record<string, unknown>, startTime: number): ActionResult {
    const waypoints = params.waypoints as Array<{ x: number; y: number; z: number }>;
    if (!Array.isArray(waypoints) || waypoints.length === 0) {
      return failResult('waypoints must be a non-empty array of {x, y, z} objects', startTime);
    }

    // Validate each waypoint
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      const invalidReason = this.moveInvalidCheck(wp.x, wp.y, wp.z);
      if (invalidReason) {
        return makeResult(
          false,
          { waypointIndex: i, waypoint: wp },
          `Waypoint ${i} invalid: ${invalidReason}`,
          startTime,
          [invalidReason],
        );
      }
    }

    // Move to the last waypoint
    const last = waypoints[waypoints.length - 1];
    this.state.eePosition = {
      x: last.x,
      y: last.y,
      z: last.z,
      roll: this.state.eePosition.roll,
      pitch: this.state.eePosition.pitch,
      yaw: this.state.eePosition.yaw,
    };
    this.state.homed = false;
    this.state.mode = 'idle';

    return makeResult(
      true,
      {
        waypointsCompleted: waypoints.length,
        finalPose: { ...this.state.eePosition },
        totalDistanceM: waypoints.reduce((sum, wp, i) => {
          if (i === 0) return 0;
          const prev = waypoints[i - 1];
          return sum + Math.sqrt(
            (wp.x - prev.x) ** 2 + (wp.y - prev.y) ** 2 + (wp.z - prev.z) ** 2,
          );
        }, 0),
      },
      `Cartesian path completed: ${waypoints.length} waypoints`,
      startTime,
      [],
      ['grip', 'get_end_effector_pose'],
    );
  }

  private getEndEffectorPose(startTime: number): ActionResult {
    return makeResult(
      true,
      {
        position: { ...this.state.eePosition },
        jointAngles: [...this.state.jointAngles],
        gripperState: this.state.gripperState,
      },
      `EE at (${this.state.eePosition.x}, ${this.state.eePosition.y}, ${this.state.eePosition.z})`,
      startTime,
      [],
      ['move_to_pose', 'cartesian_path'],
    );
  }

  private setPayload(params: Record<string, unknown>, startTime: number): ActionResult {
    const weight = Number(params.weight);
    if (isNaN(weight) || weight < 0) {
      return failResult('weight must be a non-negative number', startTime);
    }
    if (weight > 5) {
      return makeResult(
        false,
        { weight, maxPayload: 5 },
        `Payload ${weight}kg exceeds maximum (5kg)`,
        startTime,
        ['Exceeding max payload may cause arm failure'],
      );
    }

    this.state.payload = weight;
    return makeResult(
      true,
      { payload: weight, maxPayload: 5 },
      `Payload set to ${weight}kg`,
      startTime,
      weight > 3 ? ['Payload above 3kg — reduce speed for safety'] : [],
      ['grip', 'move_to_pose'],
    );
  }
}
