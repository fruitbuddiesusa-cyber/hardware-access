/**
 * Transport Router — Routes commands based on priority
 * PDF Spec Section 7: Low Latency Architecture
 */

import type { ActionResult, TransportPriority, LatencyBudget } from './types';

// ─── Latency Budgets ───────────────────────────────────────────────────
const LATENCY_BUDGETS: LatencyBudget[] = [
  { operationType: 'emergency_stop', targetMs: 10, maxMs: 50 },
  { operationType: 'joint_control', targetMs: 2, maxMs: 5 },
  { operationType: 'robot_movement', targetMs: 20, maxMs: 50 },
  { operationType: 'drone_flight', targetMs: 50, maxMs: 100 },
  { operationType: 'printer_command', targetMs: 100, maxMs: 500 },
  { operationType: 'camera_capture', targetMs: 200, maxMs: 1000 },
  { operationType: 'phone_command', targetMs: 300, maxMs: 1000 },
  { operationType: 'ai_decision', targetMs: 2000, maxMs: 5000 },
  { operationType: 'ui_update', targetMs: 50, maxMs: 100 },
];

/**
 * Transport Router class
 * Selects communication protocol based on command priority
 * Latency targets: Emergency <1ms, Critical <5ms, Fast <20ms, Normal <200ms
 */
export class TransportRouter {
  private latencyLog: Map<string, number[]> = new Map();

  /**
   * Route a command to the appropriate transport
   */
  async send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>,
    priority: TransportPriority = 'normal'
  ): Promise<ActionResult> {
    const transport = this.selectTransport(priority);
    const startTime = performance.now();

    try {
      const result = await transport.send(deviceId, action, params);
      const elapsed = performance.now() - startTime;

      // Track latency
      this.trackLatency(deviceId, elapsed);

      return {
        ...result,
        latencyMs: parseFloat(elapsed.toFixed(2)),
        timestamp: Date.now(),
      };
    } catch (error) {
      const elapsed = performance.now() - startTime;
      return {
        success: false,
        data: {},
        message: error instanceof Error ? error.message : 'Transport error',
        latencyMs: parseFloat(elapsed.toFixed(2)),
        timestamp: Date.now(),
        warnings: [],
        nextSuggestedActions: ['retry'],
      };
    }
  }

  /**
   * Select transport based on priority
   */
  private selectTransport(priority: TransportPriority): Transport {
    switch (priority) {
      case 'emergency':
        return new SharedMemoryTransport();
      case 'critical':
        return new UDPTransport();
      case 'fast':
        return new WebSocketTransport();
      case 'normal':
      default:
        return new RESTTransport();
    }
  }

  /**
   * Track per-device latency
   */
  private trackLatency(deviceId: string, latencyMs: number): void {
    if (!this.latencyLog.has(deviceId)) {
      this.latencyLog.set(deviceId, []);
    }
    const log = this.latencyLog.get(deviceId)!;
    log.push(latencyMs);
    if (log.length > 100) log.shift();
  }

  /**
   * Get average latency for a device
   */
  getAverageLatency(deviceId: string): number {
    const log = this.latencyLog.get(deviceId);
    if (!log || log.length === 0) return 0;
    return log.reduce((a, b) => a + b, 0) / log.length;
  }

  /**
   * Get latency budgets
   */
  getLatencyBudgets(): LatencyBudget[] {
    return [...LATENCY_BUDGETS];
  }
}

// ─── Transport Interfaces ──────────────────────────────────────────────
interface Transport {
  send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>
  ): Promise<Omit<ActionResult, 'latencyMs' | 'timestamp'>>;
}

/**
 * Shared Memory Transport — <1ms latency for emergency stop
 */
class SharedMemoryTransport implements Transport {
  async send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>
  ) {
    // In production: write to shared memory region via mmap
    // For now: direct execution simulation
    return {
      success: true,
      data: { action, params, transport: 'shared_memory', deviceId },
      message: `Emergency action "${action}" executed via shared memory`,
      warnings: [],
      nextSuggestedActions: [],
    };
  }
}

/**
 * UDP Transport — <5ms latency for critical commands
 */
class UDPTransport implements Transport {
  async send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>
  ) {
    // In production: send UDP datagram to device
    return {
      success: true,
      data: { action, params, transport: 'udp', deviceId },
      message: `Critical action "${action}" sent via UDP`,
      warnings: [],
      nextSuggestedActions: [],
    };
  }
}

/**
 * WebSocket Transport — <20ms latency for persistent connections
 */
class WebSocketTransport implements Transport {
  async send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>
  ) {
    // In production: send via existing WebSocket connection
    return {
      success: true,
      data: { action, params, transport: 'websocket', deviceId },
      message: `Fast action "${action}" sent via WebSocket`,
      warnings: [],
      nextSuggestedActions: [],
    };
  }
}

/**
 * REST Transport — <200ms latency for normal operations
 */
class RESTTransport implements Transport {
  async send(
    deviceId: string,
    action: string,
    params: Record<string, unknown>
  ) {
    // In production: HTTP POST to device API
    return {
      success: true,
      data: { action, params, transport: 'rest', deviceId },
      message: `Action "${action}" sent via REST API`,
      warnings: [],
      nextSuggestedActions: [],
    };
  }
}

// Singleton instance
export const transportRouter = new TransportRouter();
