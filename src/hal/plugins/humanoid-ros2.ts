/**
 * ROS 2 Humanoid Robot Plugin
 * Protocol: ROS 2 (topics/services/actions)
 * Generic humanoid control via ROS 2 middleware.
 * Supports simulation mode when no real ROS 2 master is found.
 *
 * Capabilities: MOVEMENT, MANIPULATION, VISION, LOCOMOTION
 * deviceClass: "humanoid"
 * connectionType: "wifi"
 * maxUpdateRateHz: 50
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

// ─── ROS 2 Internal State ────────────────────────────────────────────
interface ROS2HumanoidState {
  isStanding: boolean;
  isWalking: boolean;
  position: { x: number; y: number; z: number };
  orientation: { roll: number; pitch: number; yaw: number };
  walkSpeed: number;
  gripForce: number;
  compliantMode: boolean;
  leftFootContact: boolean;
  rightFootContact: boolean;
  jointPositions: Record<string, number>;
  imuData: { accX: number; accY: number; accZ: number; gyroX: number; gyroY: number; gyroZ: number };
  batteryLevel: number;
  errors: string[];
  connectedAt: number;
  // ROS 2 metadata
  domainId: number;
  rosNamespace: string;
  topicNames: Record<string, string>;
  serviceNames: Record<string, string>;
}

// ─── Plugin Class ────────────────────────────────────────────────────
export class HumanoidROS2Plugin implements HardwarePlugin {
  private state: ROS2HumanoidState;
  private initialized = false;
  private deviceId: string;

  constructor() {
    this.deviceId = `humanoid-ros2-${Date.now()}`;
    this.state = this.getDefaultState();
  }

  private getDefaultState(): ROS2HumanoidState {
    return {
      isStanding: false,
      isWalking: false,
      position: { x: 0, y: 0, z: 0 },
      orientation: { roll: 0, pitch: 0, yaw: 0 },
      walkSpeed: 0.5,
      gripForce: 20,
      compliantMode: false,
      leftFootContact: true,
      rightFootContact: true,
      jointPositions: {
        left_hip_pitch: 0, left_hip_roll: 0, left_knee: 0, left_ankle: 0,
        right_hip_pitch: 0, right_hip_roll: 0, right_knee: 0, right_ankle: 0,
        left_shoulder_pitch: 0, left_shoulder_roll: 0, left_elbow: 0,
        right_shoulder_pitch: 0, right_shoulder_roll: 0, right_elbow: 0,
        head_yaw: 0, head_pitch: 0,
      },
      imuData: { accX: 0, accY: 0, accZ: 9.81, gyroX: 0, gyroY: 0, gyroZ: 0 },
      batteryLevel: 80,
      errors: [],
      connectedAt: Date.now(),
      // ROS 2 metadata
      domainId: 0,
      rosNamespace: '/humanoid',
      topicNames: {
        joint_states: '/humanoid/joint_states',
        imu: '/humanoid/imu',
        cmd_vel: '/humanoid/cmd_vel',
        odom: '/humanoid/odom',
        camera_head: '/humanoid/head/image_raw',
        camera_chest: '/humanoid/chest/image_raw',
        lidar: '/humanoid/scan',
        foot_contacts: '/humanoid/foot_contacts',
        balance: '/humanoid/balance_status',
      },
      serviceNames: {
        stand_up: '/humanoid/stand_up',
        sit_down: '/humanoid/sit_down',
        pick_up: '/humanoid/pick_up',
        place: '/humanoid/place',
        emergency_stop: '/humanoid/emergency_stop',
        set_walk_speed: '/humanoid/set_walk_speed',
        set_grip_force: '/humanoid/set_grip_force',
        enable_compliant: '/humanoid/enable_compliant',
        enable_rigid: '/humanoid/enable_rigid',
      },
    };
  }

  async initialize(config: Record<string, unknown> = {}): Promise<boolean> {
    if (this.initialized) return true;

    // Apply config overrides for ROS 2
    if (config.domainId !== undefined) this.state.domainId = Number(config.domainId);
    if (config.namespace !== undefined) {
      this.state.rosNamespace = String(config.namespace);
      // Rebuild topic/service names with new namespace
      const ns = this.state.rosNamespace;
      for (const key of Object.keys(this.state.topicNames)) {
        this.state.topicNames[key] = `${ns}/${key}`;
      }
      for (const key of Object.keys(this.state.serviceNames)) {
        this.state.serviceNames[key] = `${ns}/${key}`;
      }
    }

    // In production: would connect to ROS 2 daemon via rclnodejs
    // Falls back to simulation if no ROS 2 master is found
    this.initialized = true;
    return true;
  }

  async shutdown(): Promise<void> {
    if (this.state.isStanding) {
      await this.executeAction('sit_down', {});
    }
    this.initialized = false;
  }

  getDeviceInfo(): DeviceInfo {
    return {
      id: this.deviceId,
      name: 'ROS 2 Humanoid Robot',
      manufacturer: 'Generic (ROS 2)',
      model: 'ROS2-Humanoid',
      deviceClass: 'humanoid',
      capabilities: [DeviceCapability.MOVEMENT, DeviceCapability.MANIPULATION, DeviceCapability.VISION, DeviceCapability.LOCOMOTION],
      connectionType: 'wifi',
      firmwareVersion: 'ros2-humble-2024.1',
      hardwareVersion: 'gen2',
      serialNumber: `ROS2-HM-${randInt(1000, 9999)}`,
      maxUpdateRateHz: 50,
      safetyCritical: true,
      supportedActions: [
        'stand_up', 'sit_down', 'walk_to', 'walk_path', 'turn',
        'pick_up', 'place', 'wave', 'point_at', 'look_at', 'speak',
        'get_joint_states', 'get_imu_data', 'get_camera_feed', 'get_lidar_scan',
        'set_walk_speed', 'set_grip_force',
        'enable_compliant_mode', 'enable_rigid_mode',
        'get_foot_contacts', 'get_balance_status', 'emergency_stop',
      ],
      metadata: {
        protocol: 'ros2',
        domainId: this.state.domainId,
        namespace: this.state.rosNamespace,
        topics: this.state.topicNames,
        services: this.state.serviceNames,
      },
    };
  }

  async getState(): Promise<DeviceState> {
    return {
      deviceId: this.deviceId,
      timestamp: Date.now(),
      isConnected: this.initialized,
      isBusy: this.state.isWalking,
      errorState: this.state.errors.length > 0 ? this.state.errors.join('; ') : null,
      batteryLevel: this.state.batteryLevel,
      temperature: randFloat(35, 45),
      position: {
        x: this.state.position.x,
        y: this.state.position.y,
        z: this.state.position.z,
        roll: this.state.orientation.roll,
        pitch: this.state.orientation.pitch,
        yaw: this.state.orientation.yaw,
      },
      velocity: this.state.isWalking
        ? { vx: this.state.walkSpeed, vy: 0, vz: 0, vroll: 0, vpitch: 0, vyaw: 0 }
        : { vx: 0, vy: 0, vz: 0, vroll: 0, vpitch: 0, vyaw: 0 },
      customState: {
        isStanding: this.state.isStanding,
        isWalking: this.state.isWalking,
        walkSpeed: this.state.walkSpeed,
        gripForce: this.state.gripForce,
        compliantMode: this.state.compliantMode,
        leftFootContact: this.state.leftFootContact,
        rightFootContact: this.state.rightFootContact,
        jointPositions: { ...this.state.jointPositions },
        imuData: { ...this.state.imuData },
        domainId: this.state.domainId,
        rosNamespace: this.state.rosNamespace,
      },
    };
  }

  async executeAction(action: string, params: Record<string, unknown> = {}): Promise<ActionResult> {
    if (!this.initialized) {
      return makeErrorResult('Plugin not initialized', Date.now());
    }

    const startTime = Date.now();

    switch (action) {
      case 'stand_up': {
        await sleep(600);
        this.state.isStanding = true;
        this.state.position.z = 1.2;
        return makeActionResult(
          true,
          { isStanding: true, height: '1.2m', rosService: this.state.serviceNames.stand_up },
          'Standing up via ROS 2 service',
          startTime,
          [],
          ['walk_to', 'get_joint_states'],
        );
      }

      case 'sit_down': {
        await sleep(600);
        this.state.isStanding = false;
        this.state.isWalking = false;
        this.state.position.z = 0.5;
        return makeActionResult(
          true,
          { isStanding: false, rosService: this.state.serviceNames.sit_down },
          'Sitting down via ROS 2 service',
          startTime,
        );
      }

      case 'walk_to': {
        if (!this.state.isStanding) {
          return makeErrorResult('Must be standing to walk', startTime);
        }
        const tx = Number(params.x) || 1;
        const ty = Number(params.y) || 0;
        const dist = Math.sqrt((tx - this.state.position.x) ** 2 + (ty - this.state.position.y) ** 2);
        this.state.isWalking = true;
        await sleep(Math.min(dist * 500, 2000));
        this.state.position = { x: tx, y: ty, z: this.state.position.z };
        this.state.isWalking = false;
        return makeActionResult(
          true,
          {
            arrived: true,
            position: { ...this.state.position },
            distance: `${dist.toFixed(2)}m`,
            rosTopic: this.state.topicNames.cmd_vel,
          },
          `Walked to (${tx}, ${ty}) via ROS 2 — ${dist.toFixed(2)}m`,
          startTime,
          [],
          ['get_balance_status', 'get_foot_contacts'],
        );
      }

      case 'walk_path': {
        if (!this.state.isStanding) {
          return makeErrorResult('Must be standing to walk', startTime);
        }
        const wps = (params.waypoints as Array<{ x: number; y: number }>) || [{ x: 1, y: 0 }];
        this.state.isWalking = true;
        await sleep(1000);
        const last = wps[wps.length - 1];
        this.state.position = { x: last.x, y: last.y, z: this.state.position.z };
        this.state.isWalking = false;
        return makeActionResult(
          true,
          { waypointsCompleted: wps.length, finalPosition: last, rosTopic: this.state.topicNames.cmd_vel },
          `Walked ${wps.length} waypoints via ROS 2`,
          startTime,
        );
      }

      case 'turn': {
        const angle = Number(params.angle) || 0;
        await sleep(300);
        this.state.orientation.yaw = angle;
        return makeActionResult(
          true,
          { yaw: angle, rosTopic: this.state.topicNames.cmd_vel },
          `Turned to ${angle}° via ROS 2`,
          startTime,
        );
      }

      case 'pick_up': {
        if (!this.state.isStanding) {
          return makeErrorResult('Must be standing to pick up objects', startTime);
        }
        const obj = (params.object as string) || 'object';
        const hand = (params.hand as string) || 'right';
        await sleep(800);
        return makeActionResult(
          true,
          { object: obj, hand, gripForce: this.state.gripForce, rosService: this.state.serviceNames.pick_up },
          `Picked up ${obj} with ${hand} hand via ROS 2`,
          startTime,
        );
      }

      case 'place': {
        await sleep(600);
        return makeActionResult(
          true,
          { placed: true, rosService: this.state.serviceNames.place },
          'Placed object via ROS 2',
          startTime,
        );
      }

      case 'wave': {
        const hand = (params.hand as string) || 'right';
        await sleep(1500);
        return makeActionResult(
          true,
          { hand, gesture: 'wave', rosTopic: this.state.topicNames.cmd_vel },
          `Waved ${hand} hand via ROS 2`,
          startTime,
        );
      }

      case 'point_at': {
        await sleep(500);
        return makeActionResult(
          true,
          { target: { x: params.x, y: params.y, z: params.z }, rosTopic: this.state.topicNames.cmd_vel },
          'Pointing at target via ROS 2',
          startTime,
        );
      }

      case 'look_at': {
        await sleep(300);
        return makeActionResult(
          true,
          {
            headOrientation: { yaw: randFloat(-45, 45), pitch: randFloat(-30, 30) },
            rosTopic: this.state.topicNames.cmd_vel,
          },
          'Looking at target via ROS 2',
          startTime,
        );
      }

      case 'speak': {
        const text = (params.text as string) || 'Hello';
        await sleep(Math.min(text.length * 50, 2000));
        return makeActionResult(
          true,
          { text, rosTopic: '/humanoid/speak' },
          `Spoke "${text}" via ROS 2`,
          startTime,
        );
      }

      case 'get_joint_states': {
        const joints: Record<string, { position: number; velocity: number }> = {};
        for (const [name, pos] of Object.entries(this.state.jointPositions)) {
          joints[name] = { position: pos + randFloat(-0.01, 0.01), velocity: randFloat(-0.3, 0.3) };
        }
        return makeActionResult(
          true,
          { joints, rosTopic: this.state.topicNames.joint_states },
          'Joint states via ROS 2 topic',
          startTime,
        );
      }

      case 'get_imu_data': {
        return makeActionResult(
          true,
          {
            accX: randFloat(-0.1, 0.1),
            accY: randFloat(-0.1, 0.1),
            accZ: 9.81 + randFloat(-0.05, 0.05),
            gyroX: randFloat(-0.02, 0.02),
            gyroY: randFloat(-0.02, 0.02),
            gyroZ: randFloat(-0.02, 0.02),
            rosTopic: this.state.topicNames.imu,
          },
          'IMU data via ROS 2 topic',
          startTime,
        );
      }

      case 'get_camera_feed': {
        const camera = (params.camera as string) || 'head';
        const topicKey = camera === 'head' ? 'camera_head' : 'camera_chest';
        return makeActionResult(
          true,
          {
            frameUrl: `/feeds/ros2_cam_${camera}_${Date.now()}.jpg`,
            camera,
            resolution: '640x480',
            encoding: 'RGB8',
            rosTopic: this.state.topicNames[topicKey],
          },
          `Camera feed from ${camera} via ROS 2`,
          startTime,
        );
      }

      case 'get_lidar_scan': {
        const pointCount = randInt(10000, 40000);
        return makeActionResult(
          true,
          {
            pointCount,
            scanType: '3D',
            fieldOfView: '360° horizontal, 30° vertical',
            rangeMax: '25m',
            rosTopic: this.state.topicNames.lidar,
          },
          `LiDAR scan: ${pointCount} points via ROS 2`,
          startTime,
        );
      }

      case 'set_walk_speed': {
        const speed = Number(params.speed);
        if (isNaN(speed) || speed < 0.1 || speed > 1.5) {
          return makeErrorResult('Speed must be between 0.1 and 1.5 m/s', startTime);
        }
        this.state.walkSpeed = speed;
        return makeActionResult(
          true,
          { walkSpeed: speed, rosService: this.state.serviceNames.set_walk_speed },
          `Walk speed set to ${speed} m/s via ROS 2`,
          startTime,
        );
      }

      case 'set_grip_force': {
        const force = Number(params.force);
        if (isNaN(force) || force < 1 || force > 50) {
          return makeErrorResult('Force must be between 1 and 50 N', startTime);
        }
        this.state.gripForce = force;
        return makeActionResult(
          true,
          { gripForce: force, rosService: this.state.serviceNames.set_grip_force },
          `Grip force set to ${force} N via ROS 2`,
          startTime,
        );
      }

      case 'enable_compliant_mode': {
        this.state.compliantMode = true;
        return makeActionResult(
          true,
          { compliantMode: true, rosService: this.state.serviceNames.enable_compliant },
          'Compliant mode enabled via ROS 2 — robot will yield to external forces',
          startTime,
        );
      }

      case 'enable_rigid_mode': {
        this.state.compliantMode = false;
        return makeActionResult(
          true,
          { compliantMode: false, rosService: this.state.serviceNames.enable_rigid },
          'Rigid mode enabled via ROS 2 — robot will resist external forces',
          startTime,
        );
      }

      case 'get_foot_contacts': {
        if (this.state.isWalking) {
          this.state.leftFootContact = Math.random() > 0.2;
          this.state.rightFootContact = Math.random() > 0.2;
        }
        return makeActionResult(
          true,
          {
            left: this.state.leftFootContact,
            right: this.state.rightFootContact,
            bothInContact: this.state.leftFootContact && this.state.rightFootContact,
            rosTopic: this.state.topicNames.foot_contacts,
          },
          'Foot contacts via ROS 2 topic',
          startTime,
        );
      }

      case 'get_balance_status': {
        const stability = this.state.isWalking
          ? randFloat(0.7, 0.95)
          : this.state.isStanding
            ? randFloat(0.95, 1.0)
            : 1.0;
        return makeActionResult(
          true,
          {
            stability,
            isBalanced: stability > 0.8,
            centerOfMass: { x: randFloat(-0.02, 0.02), y: randFloat(-0.02, 0.02), z: this.state.isStanding ? 0.8 : 0.3 },
            rosTopic: this.state.topicNames.balance,
          },
          `Balance: ${(stability * 100).toFixed(1)}% stable`,
          startTime,
          stability < 0.7 ? ['Low stability — risk of falling'] : [],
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
        name: 'stand_up',
        description: 'Stand up from seated/crouched position via ROS 2 service call',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 3000,
      },
      {
        name: 'sit_down',
        description: 'Sit down from standing position via ROS 2 service call',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'caution',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'walk_to',
        description: 'Walk to a target position (x, y) via ROS 2 nav2 action server',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X position in meters' },
            y: { type: 'number', description: 'Target Y position in meters' },
            speed: { type: 'number', description: 'Walking speed in m/s', default: 0.5, minimum: 0.1, maximum: 1.5 },
          },
          required: ['x', 'y'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 5000,
      },
      {
        name: 'walk_path',
        description: 'Walk along a series of waypoints via ROS 2 nav2',
        parameters: {
          type: 'object',
          properties: {
            waypoints: {
              type: 'array',
              description: 'Array of {x, y} waypoints',
              items: {
                type: 'object',
                properties: { x: { type: 'number' }, y: { type: 'number' } },
                required: ['x', 'y'],
              },
            },
          },
          required: ['waypoints'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 10000,
      },
      {
        name: 'turn',
        description: 'Turn to face a specific angle via ROS 2 cmd_vel',
        parameters: {
          type: 'object',
          properties: {
            angle: { type: 'number', description: 'Target angle in degrees (-180 to 180)' },
          },
          required: ['angle'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'pick_up',
        description: 'Pick up an object with the gripper via ROS 2 service',
        parameters: {
          type: 'object',
          properties: {
            object: { type: 'string', description: 'Object name or ID' },
            hand: { type: 'string', description: 'Hand to use (left/right)', default: 'right', enum: ['left', 'right'] },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 3000,
      },
      {
        name: 'place',
        description: 'Place a held object down via ROS 2 service',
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
        name: 'wave',
        description: 'Wave a hand as a greeting gesture via ROS 2 action',
        parameters: {
          type: 'object',
          properties: {
            hand: { type: 'string', description: 'Hand to wave', default: 'right', enum: ['left', 'right'] },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 2000,
      },
      {
        name: 'point_at',
        description: 'Point at a target position via ROS 2 action',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X' },
            y: { type: 'number', description: 'Target Y' },
            z: { type: 'number', description: 'Target Z' },
          },
          required: ['x', 'y', 'z'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1500,
      },
      {
        name: 'look_at',
        description: 'Turn head to look at a position via ROS 2 action',
        parameters: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Target X' },
            y: { type: 'number', description: 'Target Y' },
            z: { type: 'number', description: 'Target Z' },
          },
          required: ['x', 'y', 'z'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 1000,
      },
      {
        name: 'speak',
        description: 'Speak a text phrase through the robot speaker via ROS 2 topic',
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
        description: 'Get all joint positions and velocities from /joint_states topic',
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
        description: 'Get IMU accelerometer and gyroscope data from /imu topic',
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
        description: 'Get a frame from the robot camera via ROS 2 Image topic',
        parameters: {
          type: 'object',
          properties: {
            camera: { type: 'string', description: 'Camera source', default: 'head', enum: ['head', 'chest'] },
          },
          required: [],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'get_lidar_scan',
        description: 'Get a 3D LiDAR scan from /scan topic',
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
        description: 'Set the walking speed via ROS 2 parameter',
        parameters: {
          type: 'object',
          properties: {
            speed: { type: 'number', description: 'Walking speed in m/s', minimum: 0.1, maximum: 1.5 },
          },
          required: ['speed'],
        },
        safetyLevel: 'safe',
        requiresConfirmation: false,
        estimatedDurationMs: 100,
      },
      {
        name: 'set_grip_force',
        description: 'Set the gripper force via ROS 2 parameter',
        parameters: {
          type: 'object',
          properties: {
            force: { type: 'number', description: 'Grip force in Newtons', minimum: 1, maximum: 50 },
          },
          required: ['force'],
        },
        safetyLevel: 'caution',
        requiresConfirmation: true,
        estimatedDurationMs: 100,
      },
      {
        name: 'enable_compliant_mode',
        description: 'Enable compliant (soft) control mode for safe interaction via ROS 2 service',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
        safetyLevel: 'dangerous',
        requiresConfirmation: true,
        estimatedDurationMs: 200,
      },
      {
        name: 'enable_rigid_mode',
        description: 'Enable rigid (stiff) control mode for precise movements via ROS 2 service',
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
        description: 'Get foot contact sensor readings from /foot_contacts topic',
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
        description: 'Get balance and stability status from /balance_status topic',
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
        description: 'Immediately halt all motion via ROS 2 service (must complete within 100ms)',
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
    this.state.isWalking = false;
    this.state.isStanding = false;
    this.state.walkSpeed = 0;
    this.state.compliantMode = false;

    return {
      success: true,
      data: {
        allMotionHalted: true,
        motorsDisabled: true,
        rosService: this.state.serviceNames.emergency_stop,
      },
      message: 'EMERGENCY STOP — all motion halted via ROS 2',
      latencyMs: 0, // Near-instant
      timestamp: Date.now(),
      warnings: ['Robot is now in emergency stop state — must reinitialize'],
      nextSuggestedActions: ['stand_up'],
    };
  }
}
