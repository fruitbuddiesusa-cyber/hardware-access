/**
 * HAL Device Control Loop
 * Runs at a device's configured update rate, processing commands
 * from a priority queue and caching/broadcasting state.
 */

import type { HardwarePlugin, ControlLoopCommand, ControlLoopState, ActionResult, TransportPriority } from './types';

// ─── Default Configuration ───────────────────────────────────────────
const DEFAULT_HZ = 10;
const MAX_QUEUE_DEPTH = 100;
const COMMAND_TIMEOUT_MS = 5000;

/**
 * Device Control Loop
 * Executes commands at the device's max_update_rate_hz,
 * maintains a priority command queue, and tracks state/latency.
 */
export class DeviceControlLoop {
  private deviceId: string;
  private plugin: HardwarePlugin;
  private hz: number;
  private maxQueueDepth: number;

  private commandQueue: ControlLoopCommand[] = [];
  private running: boolean = false;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  // State tracking
  private state: ControlLoopState;
  private latencies: number[] = [];
  private maxLatencyHistory = 100;

  // Callbacks
  private onStateUpdate?: (deviceId: string, state: ControlLoopState) => void;

  constructor(
    deviceId: string,
    plugin: HardwarePlugin,
    options?: {
      hz?: number;
      maxQueueDepth?: number;
      onStateUpdate?: (deviceId: string, state: ControlLoopState) => void;
    }
  ) {
    this.deviceId = deviceId;
    this.plugin = plugin;
    this.hz = options?.hz || DEFAULT_HZ;
    this.maxQueueDepth = options?.maxQueueDepth || MAX_QUEUE_DEPTH;
    this.onStateUpdate = options?.onStateUpdate;

    this.state = {
      deviceId,
      running: false,
      hz: this.hz,
      queueDepth: 0,
      maxQueueDepth: this.maxQueueDepth,
      lastTickMs: 0,
      avgLatencyMs: 0,
      totalCommands: 0,
      failedCommands: 0,
    };
  }

  /**
   * Start the control loop
   */
  start(): void {
    if (this.running) return;

    this.running = true;
    this.state.running = true;
    const intervalMs = 1000 / this.hz;

    this.intervalHandle = setInterval(() => {
      this.tick();
    }, intervalMs);
  }

  /**
   * Stop the control loop
   */
  stop(): void {
    this.running = false;
    this.state.running = false;

    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }

    // Reject all pending commands
    for (const cmd of this.commandQueue) {
      cmd.reject(new Error('Control loop stopped'));
    }
    this.commandQueue = [];
    this.state.queueDepth = 0;
  }

  /**
   * Enqueue a command for execution
   * Returns a promise that resolves with the action result
   */
  enqueue(
    action: string,
    params: Record<string, unknown> = {},
    priority: TransportPriority = 'normal'
  ): Promise<ActionResult> {
    return new Promise((resolve, reject) => {
      if (this.commandQueue.length >= this.maxQueueDepth) {
        reject(new Error(`Command queue full (max ${this.maxQueueDepth})`));
        return;
      }

      const command: ControlLoopCommand = {
        id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        action,
        params,
        priority,
        createdAt: Date.now(),
        resolve,
        reject,
      };

      // Insert based on priority (emergency first, then critical, fast, normal)
      this.insertByPriority(command);
      this.state.queueDepth = this.commandQueue.length;
    });
  }

  /**
   * Get current control loop state
   */
  getState(): ControlLoopState {
    return { ...this.state };
  }

  /**
   * Get the number of pending commands
   */
  getQueueDepth(): number {
    return this.commandQueue.length;
  }

  /**
   * Clear all pending commands (does not affect currently executing command)
   */
  clearQueue(): void {
    const rejected = this.commandQueue.splice(0);
    for (const cmd of rejected) {
      cmd.reject(new Error('Command cancelled - queue cleared'));
    }
    this.state.queueDepth = 0;
  }

  /**
   * Check if the control loop is running
   */
  isRunning(): boolean {
    return this.running;
  }

  // ─── Private Methods ─────────────────────────────────────────────

  /**
   * Process one tick of the control loop
   */
  private async tick(): Promise<void> {
    if (!this.running) return;

    const tickStart = Date.now();
    this.state.lastTickMs = tickStart;

    // Process the highest priority command
    if (this.commandQueue.length > 0) {
      const command = this.commandQueue.shift()!;
      this.state.queueDepth = this.commandQueue.length;

      try {
        // Check for timeout
        if (Date.now() - command.createdAt > COMMAND_TIMEOUT_MS) {
          command.reject(new Error('Command timed out'));
          this.state.failedCommands++;
          return;
        }

        // Execute the command
        const result = await this.plugin.executeAction(command.action, command.params);

        // Track latency
        const latency = Date.now() - tickStart;
        this.recordLatency(latency);

        this.state.totalCommands++;
        if (!result.success) {
          this.state.failedCommands++;
        }

        command.resolve({
          ...result,
          latencyMs: latency,
        });
      } catch (error) {
        this.state.failedCommands++;
        this.state.totalCommands++;
        command.reject(error instanceof Error ? error : new Error(String(error)));
      }
    }

    // Notify state update
    this.onStateUpdate?.(this.deviceId, this.getState());
  }

  /**
   * Insert command into queue by priority order
   */
  private insertByPriority(command: ControlLoopCommand): void {
    const priorityOrder: Record<TransportPriority, number> = {
      emergency: 0,
      critical: 1,
      fast: 2,
      normal: 3,
    };

    const cmdPriority = priorityOrder[command.priority];

    let insertIndex = this.commandQueue.length;
    for (let i = 0; i < this.commandQueue.length; i++) {
      const existingPriority = priorityOrder[this.commandQueue[i].priority];
      if (cmdPriority < existingPriority) {
        insertIndex = i;
        break;
      }
    }

    this.commandQueue.splice(insertIndex, 0, command);
  }

  /**
   * Record latency measurement
   */
  private recordLatency(latencyMs: number): void {
    this.latencies.push(latencyMs);
    if (this.latencies.length > this.maxLatencyHistory) {
      this.latencies.shift();
    }
    this.state.avgLatencyMs = this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
  }
}
