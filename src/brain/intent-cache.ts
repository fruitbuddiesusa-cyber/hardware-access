/**
 * Intent Cache — Fast path for common commands
 * ~80% of common hardware commands skip the LLM entirely
 * PDF Spec Section 4: Brain Intent Resolution
 */

// Cache mapping natural language patterns to device actions
export const INTENT_CACHE: Record<string, { device: string; action: string; params: Record<string, unknown> }> = {
  "take a photo": { device: "camera", action: "capture_photo", params: {} },
  "take off": { device: "drone", action: "takeoff", params: { altitude: 10 } },
  "land": { device: "drone", action: "land", params: {} },
  "start printing": { device: "printer_3d", action: "start_print", params: {} },
  "stop": { device: "*", action: "emergency_stop", params: {} },
  "stand up": { device: "humanoid", action: "stand_up", params: {} },
  "sit down": { device: "humanoid", action: "sit_down", params: {} },
  "walk forward": { device: "humanoid", action: "walk_to", params: { x: 1, y: 0, yaw: 0 } },
  "pick up": { device: "humanoid", action: "pick_up", params: {} },
  "wave": { device: "humanoid", action: "wave", params: {} },
  "pause": { device: "printer_3d", action: "pause_print", params: {} },
  "resume": { device: "printer_3d", action: "resume_print", params: {} },
  "cancel": { device: "printer_3d", action: "cancel_print", params: {} },
  "arm": { device: "drone", action: "arm", params: {} },
  "return home": { device: "drone", action: "return_to_home", params: {} },
  "home": { device: "arm", action: "home", params: {} },
  "grip": { device: "arm", action: "grip", params: { force: 50 } },
  "release": { device: "arm", action: "release", params: {} },
  "screenshot": { device: "phone", action: "screenshot", params: {} },
  "turn on": { device: "iot", action: "turn_on", params: {} },
  "turn off": { device: "iot", action: "turn_off", params: {} },
  "status": { device: "*", action: "get_status", params: {} },
  "battery": { device: "*", action: "get_status", params: {} },
  "telemetry": { device: "drone", action: "get_telemetry", params: {} },
  "temperature": { device: "printer_3d", action: "get_printer_status", params: {} },
  "read sensor": { device: "sensor", action: "read_sensor", params: {} },
  "calibrate": { device: "sensor", action: "calibrate", params: {} },
  "emergency stop": { device: "*", action: "emergency_stop", params: {} },
  "kill all": { device: "*", action: "emergency_stop", params: {} },
  "abort": { device: "*", action: "emergency_stop", params: {} },
};

/**
 * Match user input against the intent cache
 * Tries direct match first, then falls back to partial/contains matching
 */
export function matchIntent(
  input: string
): { device: string; action: string; params: Record<string, unknown> } | null {
  const normalized = input.toLowerCase().trim();

  // Direct match — O(1) lookup
  if (INTENT_CACHE[normalized]) return INTENT_CACHE[normalized];

  // Partial match — check if input contains any cached pattern or vice versa
  // Sort by pattern length descending so longer (more specific) patterns match first
  const sortedEntries = Object.entries(INTENT_CACHE).sort(
    (a, b) => b[0].length - a[0].length
  );

  for (const [pattern, mapping] of sortedEntries) {
    if (normalized.includes(pattern) || pattern.includes(normalized)) {
      return mapping;
    }
  }

  return null;
}
