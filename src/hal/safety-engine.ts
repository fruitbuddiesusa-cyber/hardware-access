/**
 * Safety Engine — Pre-flight checks, safety rules, emergency protocols
 * PDF Spec Section 13: Safety System
 */

import type { SafetyRule, SafetyCheckResult, ActionSchema } from './types';

// ─── Safety Rules Database ─────────────────────────────────────────────
const SAFETY_RULES: SafetyRule[] = [
  // Global rules
  { deviceType: 'global', rule: 'emergency_stop_timeout_ms', value: 100, category: 'global', enforcement: 'block' },
  { deviceType: 'global', rule: 'max_command_queue_depth', value: 50, category: 'global', enforcement: 'block' },
  { deviceType: 'global', rule: 'audit_all_commands', value: true, category: 'global', enforcement: 'log' },
  { deviceType: 'global', rule: 'require_confirmation_for_destructive', value: true, category: 'global', enforcement: 'block' },

  // Humanoid rules
  { deviceType: 'humanoid', rule: 'max_walk_speed_ms', value: 1.5, category: 'movement', enforcement: 'block' },
  { deviceType: 'humanoid', rule: 'max_grip_force_n', value: 50, category: 'manipulation', enforcement: 'block' },
  { deviceType: 'humanoid', rule: 'human_proximity_stop_m', value: 0.5, category: 'safety', enforcement: 'block' },
  { deviceType: 'humanoid', rule: 'collision_detection', value: true, category: 'safety', enforcement: 'block' },
  { deviceType: 'humanoid', rule: 'fall_detection', value: true, category: 'safety', enforcement: 'block' },
  { deviceType: 'humanoid', rule: 'max_tilt_angle_deg', value: 45, category: 'movement', enforcement: 'warn' },
  { deviceType: 'humanoid', rule: 'power_off_timeout_s', value: 300, category: 'power', enforcement: 'log' },

  // Drone rules
  { deviceType: 'drone', rule: 'max_altitude_m', value: 120, category: 'flight', enforcement: 'block' },
  { deviceType: 'drone', rule: 'max_speed_ms', value: 15, category: 'flight', enforcement: 'block' },
  { deviceType: 'drone', rule: 'max_distance_home_m', value: 500, category: 'flight', enforcement: 'warn' },
  { deviceType: 'drone', rule: 'min_battery_return_pct', value: 20, category: 'power', enforcement: 'block' },
  { deviceType: 'drone', rule: 'min_battery_force_land_pct', value: 10, category: 'power', enforcement: 'block' },
  { deviceType: 'drone', rule: 'lost_link_timeout_s', value: 10, category: 'connectivity', enforcement: 'block' },

  // Printer rules
  { deviceType: 'printer_3d', rule: 'max_nozzle_temp_c', value: 280, category: 'thermal', enforcement: 'block' },
  { deviceType: 'printer_3d', rule: 'max_bed_temp_c', value: 120, category: 'thermal', enforcement: 'block' },
  { deviceType: 'printer_3d', rule: 'thermal_runaway_threshold_c', value: 15, category: 'thermal', enforcement: 'block' },

  // Robotic arm rules
  { deviceType: 'arm', rule: 'max_payload_kg', value: 5, category: 'load', enforcement: 'block' },
  { deviceType: 'arm', rule: 'max_ee_speed_ms', value: 1.0, category: 'movement', enforcement: 'block' },
  { deviceType: 'arm', rule: 'force_limit_n', value: 100, category: 'force', enforcement: 'block' },
  { deviceType: 'arm', rule: 'collision_detection', value: true, category: 'safety', enforcement: 'block' },

  // Manufacturing rules
  { deviceType: 'cnc', rule: 'require_enclosure', value: true, category: 'safety', enforcement: 'block' },
  { deviceType: 'laser', rule: 'fire_detection', value: true, category: 'safety', enforcement: 'block' },
  { deviceType: 'laser', rule: 'ventilation_required', value: true, category: 'safety', enforcement: 'block' },
];

// ─── Destructive Actions Requiring Confirmation ────────────────────────
const DESTRUCTIVE_ACTIONS = new Set([
  'emergency_stop',
  'takeoff',
  'land',
  'start_print',
  'cancel_print',
  'start_cut',
  'start_job',
  'make_call',
  'send_sms',
  'pick_up',
  'place',
]);

/**
 * Safety Engine class
 */
export class SafetyEngine {
  private confirmationQueue: Map<string, (approved: boolean) => void> = new Map();

  /**
   * Check if an action is allowed based on safety rules
   */
  checkAction(
    deviceType: string,
    action: string,
    params: Record<string, unknown>,
    actionSchema?: ActionSchema
  ): SafetyCheckResult {
    const warnings: string[] = [];
    const blockedReasons: string[] = [];
    let requiresConfirmation = false;

    // Check if action requires confirmation
    if (DESTRUCTIVE_ACTIONS.has(action) || actionSchema?.requiresConfirmation) {
      requiresConfirmation = true;
    }

    // Check safety level
    if (actionSchema?.safetyLevel === 'dangerous') {
      requiresConfirmation = true;
      warnings.push(`Action "${action}" is classified as dangerous`);
    }

    // Device-specific safety checks
    const deviceRules = SAFETY_RULES.filter(
      (r) => r.deviceType === deviceType || r.deviceType === 'global'
    );

    for (const rule of deviceRules) {
      const violation = this.checkRule(rule, action, params);
      if (violation) {
        if (rule.enforcement === 'block') {
          blockedReasons.push(violation);
        } else if (rule.enforcement === 'warn') {
          warnings.push(violation);
        }
      }
    }

    return {
      allowed: blockedReasons.length === 0,
      warnings,
      blockedReasons,
      requiresConfirmation,
    };
  }

  /**
   * Check a single safety rule against action params
   */
  private checkRule(
    rule: SafetyRule,
    action: string,
    params: Record<string, unknown>
  ): string | null {
    // Altitude check for drones
    if (rule.rule === 'max_altitude_m' && action === 'takeoff') {
      const alt = params.altitude as number;
      if (alt && alt > (rule.value as number)) {
        return `Altitude ${alt}m exceeds maximum ${(rule.value as number)}m`;
      }
    }

    // Speed check
    if (rule.rule === 'max_speed_ms' && params.speed) {
      const speed = params.speed as number;
      if (speed > (rule.value as number)) {
        return `Speed ${speed}m/s exceeds maximum ${(rule.value as number)}m/s`;
      }
    }

    // Temperature checks for printers
    if (rule.rule === 'max_nozzle_temp_c' && params.temperature) {
      const temp = params.temperature as number;
      if (temp > (rule.value as number)) {
        return `Nozzle temperature ${temp}°C exceeds maximum ${(rule.value as number)}°C`;
      }
    }

    if (rule.rule === 'max_bed_temp_c' && params.bedTemp) {
      const temp = params.bedTemp as number;
      if (temp > (rule.value as number)) {
        return `Bed temperature ${temp}°C exceeds maximum ${(rule.value as number)}°C`;
      }
    }

    // Walk speed check for humanoids
    if (rule.rule === 'max_walk_speed_ms' && params.speed) {
      const speed = params.speed as number;
      if (speed > (rule.value as number)) {
        return `Walk speed ${speed}m/s exceeds maximum ${(rule.value as number)}m/s`;
      }
    }

    // Grip force check
    if (rule.rule === 'max_grip_force_n' && params.force) {
      const force = params.force as number;
      if (force > (rule.value as number)) {
        return `Grip force ${force}N exceeds maximum ${(rule.value as number)}N`;
      }
    }

    // Payload check for arms
    if (rule.rule === 'max_payload_kg' && params.weight) {
      const weight = params.weight as number;
      if (weight > (rule.value as number)) {
        return `Payload ${weight}kg exceeds maximum ${(rule.value as number)}kg`;
      }
    }

    return null;
  }

  /**
   * Request user confirmation for a safety-critical action
   */
  requestConfirmation(deviceId: string, action: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.confirmationQueue.set(`${deviceId}:${action}`, resolve);

      // Auto-reject after 30 seconds
      setTimeout(() => {
        if (this.confirmationQueue.has(`${deviceId}:${action}`)) {
          this.confirmationQueue.delete(`${deviceId}:${action}`);
          resolve(false);
        }
      }, 30000);
    });
  }

  /**
   * Confirm a pending action
   */
  confirmAction(deviceId: string, action: string, approved: boolean): void {
    const key = `${deviceId}:${action}`;
    const callback = this.confirmationQueue.get(key);
    if (callback) {
      this.confirmationQueue.delete(key);
      callback(approved);
    }
  }

  /**
   * Get all safety rules
   */
  getRules(deviceType?: string): SafetyRule[] {
    if (deviceType) {
      return SAFETY_RULES.filter(
        (r) => r.deviceType === deviceType || r.deviceType === 'global'
      );
    }
    return [...SAFETY_RULES];
  }
}

// Singleton instance
export const safetyEngine = new SafetyEngine();
