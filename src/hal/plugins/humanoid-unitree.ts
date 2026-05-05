/**
 * Unitree G1/H1/H2 Humanoid Robot Plugin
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

// ─── Joint Definitions (34+ joints) ──────────────────────────────────
const JOINT_NAMES = [
  'left_hip_pitch', 'left_hip_roll', 'left_hip_yaw',
  'left_knee', 'left_ankle_pitch', 'left_ankle_roll',
  'right_hip_pitch', 'right_hip_roll', 'right_hip_yaw',
  'right_knee', 'right_ankle_pitch', 'right_ankle_roll',
  'waist_yaw', 'waist_pitch', 'waist_roll',
  'left_shoulder_pitch', 'left_shoulder_roll', 'left_shoulder_yaw',
  'left_elbow_pitch', 'left_wrist_yaw', 'left_wrist_pitch', 'left_hand',
  'right_shoulder_pitch', 'right_shoulder_roll', 'right_shoulder_yaw',
  'right_elbow_pitch', 'right_wrist_yaw', 'right_wrist_pitch', 'right_hand',
  'neck_yaw', 'neck_pitch',
  'left_hand_thumb', 'left_hand_index', 'left_hand_middle',
  'right_hand_thumb', 'right_hand_index', 'right_hand_middle',
];

// ─── Internal State ──────────────────────────────────────────────────
interface HumanoidInternalState {
  isStanding: boolean;
  isWalking: boolean;
  position: { x: number; y: number; z: number };
  orientation: { roll: number; pitch: number; yaw: number };
  walkSpeed: number;
  gripForce: number;
  compliantMode: boolean;
  holdingObject: string | null;
  leftFootContact: boolean;
  rightFootContact: boolean;
  jointPositions: Record<string, number>;
  batteryLevel: number;
  emergencyStopped: boolean;
  mode: 'compliant' | 'rigid';
  cameraStreamActive: boolean;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class UnitreeHumanoidPlugin implements HardwarePlugin {
  private deviceId: string;
  private initialized = false;
  private state: HumanoidInternalState;
  private connectedAt: number = 0;

  constructor() {
    this.deviceId = `humanoid-unitree-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): HumanoidInternalState {
    const jointPositions: Record<string, number> = {};
    for (const name of JOINT_NAMES) {
      jointPositions[name] = 0;
    }
    return {
      isStanding: false,
      isWalking: false,
      position: { x: 0, y: 0, z: 0.5 },
      orientation: { roll: 0, pitch: 0, yaw: 0 },
      walkSpeed: 0.5,
      gripForce: 20,
      compliantMode: false,
      holdingObject: null,
      leftFootContact: true,
      rightFootContact: true,
      jointPositions,
      batteryLevel: 85,
      emergencyStopped: false,
      mode: 'rigid',
      cameraStreamActive: false,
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
    if (this.state.isStanding) {
      await this.executeAction('sit_down', {});
    }
    if (this.state.cameraStreamActive) {
      this.state.cameraStreamActive = false;
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'Unitree G1 Humanoid Robot',
      manufacturer: 'Unitree Robotics',
      model: 'G1',
      deviceClass: 'humanoid',
      capabilities: [
        DeviceCapability.MOVEMENT,
        DeviceCapability.MANIPULATION,
        DeviceCapability.VISION,
        DeviceCapability.AUDIO,
        DeviceCapability.LOCOMOTION,
      ],
      connectionType: 'wifi',
      firmwareVersion: 'v1.4.2',
      hardwareVersion: 'G1-Rev3',
      serialNumber: 'UT-G1-20250101',
      maxUpdateRateHz: 50,
      safetyCritical: true,
      supportedActions: [
        'stand_up', 'sit_down', 'walk_to', 'walk_path', 'turn',
        'pick_up', 'place', 'wave', 'point_at', 'look_at',
        'speak', 'get_joint_states', 'get_imu_data', 'get_camera_feed',
        'get_lidar_scan', 'set_walk_speed', 'set_grip_force',
        'enable_compliant_mode', 'enable_rigid_mode',
        'get_foot_contacts', 'get_balance_status', 'emergency_stop',
      ],
      metadata: {
        degreesOfFreedom: JOINT_NAMES.length,
        standingHeight: '1.2m',
        walkingSpeed: '0.1-1.5 m/s',
        payloadCapacity: '3kg',
      },
    };
  }

  async getState(): Promise<DeviceState> {
    // Simulate slow battery drain
    if (this.initialized) {
      this.drainBattery(0.01);
    }

    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.initialized,
      isBusy: this.state.isWalking || this.state.isStanding,
      errorState: this.state.emergencyStopped ? 'EMERGENCY_STOP_ACTIVE' : null,
      batteryLevel: this.state.batteryLevel,
      temperature: this.state.isWalking ? randFloat(38, 45) : randFloat(30, 36),
      position: {
        x: this.state.position.x,
        y: this.state.position.y,
        z: this.state.position.z,
        roll: this.state.orientation.roll,
        pitch: this.state.orientation.pitch,
        yaw: this.state.orientation.yaw,
      },
      velocity: this.state.isWalking
        ? {
            vx: this.state.walkSpeed * Math.cos((this.state.orientation.yaw * Math.PI) / 180),
            vy: this.state.walkSpeed * Math.sin((this.state.orientation.yaw * Math.PI) / 180),
            vz: 0,
            vroll: 0,
            vpitch: 0,
            vyaw: 0,
          }
        : null,
      customState: {
        isStanding: this.state.isStanding,
        isWalking: this.state.isWalking,
        walkSpeed: this.state.walkSpeed,
        gripForce: this.state.gripForce,
        mode: this.state.mode,
        holdingObject: this.state.holdingObject,
        leftFootContact: this.state.leftFootContact,
        rightFootContact: this.state.rightFootContact,
        jointCount: JOINT_NAMES.length,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return makeResult(false, {}, 'Plugin not initialized', Date.now(), ['Call initialize() first']);
    }
    if (this.state.emergencyStopped && action !== 'emergency_stop') {
      return makeResult(false, {}, 'Emergency stop active — clear first', Date.now(), ['Call emergency_stop to reset']);
    }

    const startTime = Date.now();

    try {
      switch (action) {
        case 'stand_up': return await this.standUp(startTime);
        case 'sit_down': return await this.sitDown(startTime);
        case 'walk_to': return await this.walkTo(params, startTime);
        case 'walk_path': return await this.walkPath(params, startTime);
        case 'turn': return await this.turn(params, startTime);
        case 'pick_up': return await this.pickUp(params, startTime);
        case 'place': return await this.place(params, startTime);
        case 'wave': return await this.wave(startTime);
        case 'point_at': return await this.pointAt(params, startTime);
        case 'look_at': return await this.lookAt(params, startTime);
        case 'speak': return await this.speak(params, startTime);
        case 'get_joint_states': return this.getJointStates(startTime);
        case 'get_imu_data': return this.getImuData(startTime);
        case 'get_camera_feed': return this.getCameraFeed(startTime);
        case 'get_lidar_scan': return this.getLidarScan(startTime);
        case 'set_walk_speed': return this.setWalkSpeed(params, startTime);
        case 'set_grip_force': return this.setGripForce(params, startTime);
        case 'enable_compliant_mode': return this.enableCompliantMode(startTime);
        case 'enable_rigid_mode': return this.enableRigidMode(startTime);
        case 'get_foot_contacts': return this.getFootContacts(startTime);
        case 'get_balance_status': return this.getBalanceStatus(startTime);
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
        name: 'stand_up',
        description: 'Stand up from any position (seated, crouched, or lying)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'sit_down',
        description: 'Sit down safely from a standing position',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'walk_to',
        description: 'Walk to target position {x, y, yaw}',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X position in meters' },
            y: { type: 'number', description: 'Target Y position in meters' },
            yaw: { type: 'number', description: 'Target yaw angle in degrees' },
          },
          required: ['x', 'y'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 5000,
      },
      {
        name: 'walk_path',
        description: 'Follow a waypoint path sequentially {waypoints: [{x, y, yaw}]}',
        parameters: {
          type: 'object',
          properties: {
            waypoints: {
              type: 'array',
              description: 'Array of waypoint objects',
              items: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  yaw: { type: 'number' },
                },
                required: ['x', 'y'],
              },
            },
          },
          required: ['waypoints'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 10000,
      },
      {
        name: 'turn',
        description: 'Turn in place by specified angle',
        parameters: {
          type: 'object',
          properties: {
            angle: { type: 'number', description: 'Turn angle in degrees (-180 to 180)' },
          },
          required: ['angle'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1500,
      },
      {
        name: 'pick_up',
        description: 'Pick up an object at the specified location',
        parameters: {
          type: 'object',
          properties: {
            object_location: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
              },
              required: ['x', 'y', 'z'],
            },
          },
          required: ['object_location'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 1500,
      },
      {
        name: 'place',
        description: 'Place held object at the specified location',
        parameters: {
          type: 'object',
          properties: {
            location: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
              },
              required: ['x', 'y', 'z'],
            },
          },
          required: ['location'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 1200,
      },
      {
        name: 'wave',
        description: 'Perform a wave greeting gesture',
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
        name: 'point_at',
        description: 'Point at a specific location in 3D space',
        parameters: {
          type: 'object',
          properties: {
            location: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
              },
              required: ['x', 'y', 'z'],
            },
          },
          required: ['location'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 800,
      },
      {
        name: 'look_at',
        description: 'Move head to look at a specific location',
        parameters: {
          type: 'object',
          properties: {
            location: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
              },
              required: ['x', 'y', 'z'],
            },
          },
          required: ['location'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 500,
      },
      {
        name: 'speak',
        description: 'Text-to-speech output through robot speaker',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'Text to speak' },
          },
          required: ['text'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'get_joint_states',
        description: 'Get all 34+ joint positions and torques',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
      {
        name: 'get_imu_data',
        description: 'Get body IMU data — orientation and acceleration',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
      {
        name: 'get_camera_feed',
        description: 'Get head camera stream URL',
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
        name: 'get_lidar_scan',
        description: 'Get 3D LiDAR point cloud data',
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
        name: 'set_walk_speed',
        description: 'Update walking speed setting',
        parameters: {
          type: 'object',
          properties: {
            speed: { type: 'number', description: 'Walking speed in m/s (0.1-1.5)', minimum: 0.1, maximum: 1.5 },
          },
          required: ['speed'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'set_grip_force',
        description: 'Update grip force setting',
        parameters: {
          type: 'object',
          properties: {
            force: { type: 'number', description: 'Grip force in Newtons (1-50)', minimum: 1, maximum: 50 },
          },
          required: ['force'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'enable_compliant_mode',
        description: 'Enable force-compliant control mode (robot yields to external forces)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 200,
      },
      {
        name: 'enable_rigid_mode',
        description: 'Enable position control mode (robot resists external forces)',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 200,
      },
      {
        name: 'get_foot_contacts',
        description: 'Get which feet are in contact with the ground',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
      {
        name: 'get_balance_status',
        description: 'Get balance and stability status',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 50,
      },
      {
        name: 'emergency_stop',
        description: 'Immediately halt all motion (must complete within 100ms)',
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
    this.state.isWalking = false;
    this.state.isStanding = false;
    this.state.walkSpeed = 0;
    this.state.holdingObject = null;
    this.state.cameraStreamActive = false;
    this.state.emergencyStopped = true;
    this.state.position.z = 0.5; // Collapsed to seated

    return {
      success: true,
      data: {
        allMotionHalted: true,
        motorsDisabled: true,
        position: { ...this.state.position },
      },
      message: 'EMERGENCY STOP — All motion halted, motors disabled',
      latencyMs: Date.now() - Date.now(), // effectively 0
      timestamp: Date.now(),
      warnings: ['Robot is now in emergency stop state. Re-initialize to recover.'],
      nextSuggestedActions: [],
    };
  }

  // ─── Action Implementations ────────────────────────────────────────

  private async standUp(startTime: number): Promise<ActionResult> {
    if (this.state.isStanding) {
      return makeResult(false, {}, 'Already standing', startTime, [], ['sit_down']);
    }
    await sleep(2000); // Simulated 2s stand-up
    this.state.isStanding = true;
    this.state.isWalking = false;
    this.state.position.z = 1.2;
    this.drainBattery(0.5);
    this.state.emergencyStopped = false;

    return makeResult(
      true,
      { isStanding: true, height: 1.2, jointPositions: { ...this.state.jointPositions } },
      'Robot stood up successfully',
      startTime,
      [],
      ['walk_to', 'wave', 'pick_up']
    );
  }

  private async sitDown(startTime: number): Promise<ActionResult> {
    if (!this.state.isStanding) {
      return makeResult(false, {}, 'Already seated', startTime, [], ['stand_up']);
    }
    if (this.state.isWalking) {
      return makeResult(false, {}, 'Cannot sit while walking — stop walking first', startTime, [], ['emergency_stop']);
    }
    await sleep(2000); // Simulated 2s sit-down
    this.state.isStanding = false;
    this.state.position.z = 0.5;
    this.drainBattery(0.3);

    return makeResult(
      true,
      { isStanding: false, height: 0.5 },
      'Robot sat down successfully',
      startTime,
      [],
      ['stand_up']
    );
  }

  private async walkTo(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.isStanding) {
      return makeResult(false, {}, 'Must be standing to walk', startTime, [], ['stand_up']);
    }

    const targetX = Number(params.x) || 0;
    const targetY = Number(params.y) || 0;
    const targetYaw = params.yaw !== undefined ? Number(params.yaw) : this.state.orientation.yaw;

    const dx = targetX - this.state.position.x;
    const dy = targetY - this.state.position.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Simulated walking time: distance / speed, capped for simulation
    const walkTimeMs = Math.min((distance / this.state.walkSpeed) * 1000, 5000);
    await sleep(Math.max(walkTimeMs, 100));

    this.state.isWalking = true;
    this.state.position.x = targetX;
    this.state.position.y = targetY;
    this.state.orientation.yaw = targetYaw;
    this.state.isWalking = false;
    this.drainBattery(distance * 0.3);

    return makeResult(
      true,
      {
        arrived: true,
        targetPosition: { x: targetX, y: targetY, yaw: targetYaw },
        distanceTraveled: parseFloat(distance.toFixed(3)),
        walkSpeed: this.state.walkSpeed,
        durationMs: parseFloat(walkTimeMs.toFixed(0)),
      },
      `Walked to (${targetX.toFixed(2)}, ${targetY.toFixed(2)}) — ${distance.toFixed(2)}m`,
      startTime,
      [],
      ['look_at', 'pick_up', 'turn']
    );
  }

  private async walkPath(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.isStanding) {
      return makeResult(false, {}, 'Must be standing to walk', startTime, [], ['stand_up']);
    }

    const waypoints = (params.waypoints as Array<{ x: number; y: number; yaw?: number }>) || [];
    if (waypoints.length === 0) {
      return makeResult(false, {}, 'No waypoints provided', startTime);
    }

    let totalDistance = 0;
    let prevX = this.state.position.x;
    let prevY = this.state.position.y;

    for (const wp of waypoints) {
      const dx = (wp.x || 0) - prevX;
      const dy = (wp.y || 0) - prevY;
      totalDistance += Math.sqrt(dx * dx + dy * dy);
      prevX = wp.x || 0;
      prevY = wp.y || 0;
    }

    // Sequential simulation — cap at 3s
    await sleep(Math.min(totalDistance / this.state.walkSpeed * 100, 3000));

    const lastWp = waypoints[waypoints.length - 1];
    this.state.position.x = lastWp.x || 0;
    this.state.position.y = lastWp.y || 0;
    if (lastWp.yaw !== undefined) {
      this.state.orientation.yaw = lastWp.yaw;
    }
    this.drainBattery(totalDistance * 0.3);

    return makeResult(
      true,
      {
        waypointsCompleted: waypoints.length,
        totalWaypoints: waypoints.length,
        finalPosition: { x: this.state.position.x, y: this.state.position.y, yaw: this.state.orientation.yaw },
        totalDistance: parseFloat(totalDistance.toFixed(3)),
      },
      `Walked path with ${waypoints.length} waypoints (${totalDistance.toFixed(2)}m total)`,
      startTime,
      [],
      ['look_at', 'pick_up', 'walk_to']
    );
  }

  private async turn(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const angle = Number(params.angle);
    if (isNaN(angle)) {
      return makeResult(false, {}, 'angle parameter required', startTime);
    }
    // Simulate rotation time proportional to angle
    const turnTimeMs = Math.min(Math.abs(angle) * 5, 2000);
    await sleep(turnTimeMs);

    this.state.orientation.yaw = this.state.orientation.yaw + angle;
    this.drainBattery(0.1);

    return makeResult(
      true,
      { currentYaw: this.state.orientation.yaw, turnCompleted: true },
      `Turned ${angle}° to yaw ${this.state.orientation.yaw.toFixed(1)}°`,
      startTime,
      [],
      ['walk_to', 'look_at']
    );
  }

  private async pickUp(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.isStanding) {
      return makeResult(false, {}, 'Must be standing to pick up objects', startTime, [], ['stand_up']);
    }
    if (this.state.holdingObject) {
      return makeResult(false, {}, `Already holding "${this.state.holdingObject}" — place it first`, startTime, [], ['place']);
    }

    const objectLocation = params.object_location as { x: number; y: number; z: number } | undefined;
    if (!objectLocation) {
      return makeResult(false, {}, 'object_location parameter required {x, y, z}', startTime);
    }

    await sleep(1500); // Simulated 1.5s pick-up
    const objectName = `object_at_${objectLocation.x}_${objectLocation.y}_${objectLocation.z}`;
    this.state.holdingObject = objectName;
    this.drainBattery(0.2);

    return makeResult(
      true,
      {
        object: objectName,
        objectLocation,
        gripForce: this.state.gripForce,
        mode: this.state.mode,
      },
      `Picked up ${objectName} at (${objectLocation.x}, ${objectLocation.y}, ${objectLocation.z})`,
      startTime,
      [],
      ['place', 'walk_to']
    );
  }

  private async place(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    if (!this.state.holdingObject) {
      return makeResult(false, {}, 'Not holding any object', startTime, [], ['pick_up']);
    }

    const location = params.location as { x: number; y: number; z: number } | undefined;
    if (!location) {
      return makeResult(false, {}, 'location parameter required {x, y, z}', startTime);
    }

    await sleep(1200); // Simulated 1.2s place
    const placedObject = this.state.holdingObject;
    this.state.holdingObject = null;
    this.drainBattery(0.15);

    return makeResult(
      true,
      {
        placedObject,
        placementLocation: location,
        gripForce: 0,
      },
      `Placed "${placedObject}" at (${location.x}, ${location.y}, ${location.z})`,
      startTime,
      [],
      ['pick_up', 'wave']
    );
  }

  private async wave(startTime: number): Promise<ActionResult> {
    if (!this.state.isStanding) {
      return makeResult(false, {}, 'Must be standing to wave', startTime, [], ['stand_up']);
    }
    await sleep(1000); // Simulated 1s wave
    this.drainBattery(0.05);

    return makeResult(
      true,
      { gesture: 'wave', hand: 'right', completed: true },
      'Waved right hand',
      startTime,
      [],
      ['point_at', 'speak']
    );
  }

  private async pointAt(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const location = params.location as { x: number; y: number; z: number } | undefined;
    if (!location) {
      return makeResult(false, {}, 'location parameter required {x, y, z}', startTime);
    }
    await sleep(800); // Simulated 0.8s point
    this.drainBattery(0.05);

    return makeResult(
      true,
      { target: location, hand: 'right', pointing: true },
      `Pointing at (${location.x}, ${location.y}, ${location.z})`,
      startTime,
      [],
      ['look_at', 'walk_to']
    );
  }

  private async lookAt(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const location = params.location as { x: number; y: number; z: number } | undefined;
    if (!location) {
      return makeResult(false, {}, 'location parameter required {x, y, z}', startTime);
    }
    await sleep(500); // Simulated 0.5s head movement

    return makeResult(
      true,
      {
        headOrientation: { pitch: randFloat(-30, 30), yaw: randFloat(-45, 45) },
        target: location,
      },
      `Looking at (${location.x}, ${location.y}, ${location.z})`,
      startTime,
      [],
      ['get_camera_feed', 'point_at']
    );
  }

  private async speak(params: Record<string, unknown>, startTime: number): Promise<ActionResult> {
    const text = params.text as string;
    if (!text) {
      return makeResult(false, {}, 'text parameter required', startTime);
    }
    const speechDurationMs = Math.min(text.length * 60, 5000);
    await sleep(speechDurationMs); // Simulated speech duration
    this.drainBattery(0.1);

    return makeResult(
      true,
      { text, durationMs: speechDurationMs, spoken: true },
      `Spoke: "${text}"`,
      startTime,
      [],
      ['wave', 'pick_up']
    );
  }

  private getJointStates(startTime: number): ActionResult {
    const joints: Record<string, { position: number; velocity: number; effort: number }> = {};
    for (const [name, pos] of Object.entries(this.state.jointPositions)) {
      joints[name] = {
        position: pos + randFloat(-0.02, 0.02),
        velocity: randFloat(-0.5, 0.5),
        effort: randFloat(0, 12),
      };
    }
    return makeResult(
      true,
      { joints, jointCount: Object.keys(joints).length },
      `Joint states retrieved (${Object.keys(joints).length} joints)`,
      startTime,
      [],
      ['get_imu_data', 'get_balance_status']
    );
  }

  private getImuData(startTime: number): ActionResult {
    const imuData = {
      orientation: { roll: randFloat(-2, 2), pitch: randFloat(-2, 2), yaw: this.state.orientation.yaw + randFloat(-1, 1) },
      linearAcceleration: { x: randFloat(-0.1, 0.1), y: randFloat(-0.1, 0.1), z: this.state.isStanding ? 9.81 : randFloat(8, 10) },
      angularVelocity: { x: randFloat(-0.02, 0.02), y: randFloat(-0.02, 0.02), z: randFloat(-0.02, 0.02) },
      magnetometer: { x: randFloat(-0.5, 0.5), y: randFloat(-0.5, 0.5), z: randFloat(0.4, 0.6) },
    };
    return makeResult(
      true,
      imuData,
      'IMU data retrieved',
      startTime,
      [],
      ['get_joint_states', 'get_balance_status']
    );
  }

  private getCameraFeed(startTime: number): ActionResult {
    this.state.cameraStreamActive = true;
    return makeResult(
      true,
      {
        streamUrl: `rtsp://humanoid-cam.local:8554/head?ts=${Date.now()}`,
        resolution: '1280x720',
        fps: 30,
        encoding: 'H.264',
      },
      'Camera feed stream URL returned',
      startTime,
      [],
      ['look_at', 'get_lidar_scan']
    );
  }

  private getLidarScan(startTime: number): ActionResult {
    const pointCount = randInt(12000, 55000);
    return makeResult(
      true,
      {
        pointCount,
        scanType: '3D',
        fieldOfView: { horizontal: '360°', vertical: '30°' },
        rangeMax: 25,
        rangeMin: 0.1,
        angularResolution: '0.18°',
        pointCloudUrl: `/scans/lidar_${Date.now()}.pcd`,
      },
      `LiDAR scan: ${pointCount.toLocaleString()} points`,
      startTime,
      [],
      ['get_camera_feed', 'walk_to']
    );
  }

  private setWalkSpeed(params: Record<string, unknown>, startTime: number): ActionResult {
    const speed = Number(params.speed);
    if (isNaN(speed) || speed < 0.1 || speed > 1.5) {
      return makeResult(false, {}, 'Speed must be between 0.1 and 1.5 m/s', startTime);
    }
    this.state.walkSpeed = speed;
    return makeResult(
      true,
      { walkSpeed: speed },
      `Walk speed set to ${speed} m/s`,
      startTime,
      [],
      ['walk_to', 'walk_path']
    );
  }

  private setGripForce(params: Record<string, unknown>, startTime: number): ActionResult {
    const force = Number(params.force);
    if (isNaN(force) || force < 1 || force > 50) {
      return makeResult(false, {}, 'Force must be between 1 and 50 N', startTime);
    }
    this.state.gripForce = force;
    return makeResult(
      true,
      { gripForce: force },
      `Grip force set to ${force} N`,
      startTime,
      [],
      ['pick_up', 'place']
    );
  }

  private enableCompliantMode(startTime: number): ActionResult {
    this.state.compliantMode = true;
    this.state.mode = 'compliant';
    return makeResult(
      true,
      { mode: 'compliant', compliantMode: true },
      'Compliant mode enabled — robot will yield to external forces',
      startTime,
      ['Robot is more susceptible to being pushed over in compliant mode'],
      ['enable_rigid_mode']
    );
  }

  private enableRigidMode(startTime: number): ActionResult {
    this.state.compliantMode = false;
    this.state.mode = 'rigid';
    return makeResult(
      true,
      { mode: 'rigid', compliantMode: false },
      'Rigid mode enabled — robot will resist external forces',
      startTime,
      [],
      ['enable_compliant_mode']
    );
  }

  private getFootContacts(startTime: number): ActionResult {
    if (this.state.isWalking) {
      this.state.leftFootContact = Math.random() > 0.3;
      this.state.rightFootContact = Math.random() > 0.3;
    } else {
      this.state.leftFootContact = true;
      this.state.rightFootContact = true;
    }
    return makeResult(
      true,
      {
        left: this.state.leftFootContact,
        right: this.state.rightFootContact,
        bothInContact: this.state.leftFootContact && this.state.rightFootContact,
      },
      'Foot contact sensors read',
      startTime,
      [],
      ['get_balance_status']
    );
  }

  private getBalanceStatus(startTime: number): ActionResult {
    const stability = this.state.isWalking
      ? randFloat(0.70, 0.95)
      : this.state.isStanding
        ? randFloat(0.95, 1.0)
        : 1.0;
    const warnings: string[] = [];
    if (stability < 0.75) {
      warnings.push('Low stability — risk of falling');
    }
    return makeResult(
      true,
      {
        stability: parseFloat(stability.toFixed(3)),
        isBalanced: stability > 0.8,
        centerOfMass: {
          x: randFloat(-0.02, 0.02),
          y: randFloat(-0.02, 0.02),
          z: this.state.isStanding ? 0.8 : 0.3,
        },
        supportPolygon: this.state.isStanding ? 'both_feet' : 'seated',
      },
      `Balance: ${(stability * 100).toFixed(1)}% stable`,
      startTime,
      warnings,
      this.state.isStanding ? ['sit_down', 'get_foot_contacts'] : ['stand_up']
    );
  }
}
