'use client'

import type { Device, ActivityEntry, CommandEntry } from '@/store/hardware-store'

// ─── Connection Mapping ───────────────────────────────────────────
const CONNECTION_MAP: Record<string, string> = {
  usb: 'USB',
  bluetooth: 'BT',
  wifi: 'WiFi',
  serial: 'USB',
  ethernet: 'Ethernet',
  mqtt: 'MQTT',
}

// ─── Parse JSON field safely ──────────────────────────────────────
function parseJSON<T>(value: unknown, fallback: T): T {
  if (!value) return fallback
  if (typeof value === 'object') return value as T
  try {
    return JSON.parse(String(value))
  } catch {
    return fallback
  }
}

// ─── Map API Device to Frontend Device ────────────────────────────
export function mapApiDevice(apiDevice: Record<string, unknown>): Device {
  const type = String(apiDevice.type || 'sensor')
  const metadata = parseJSON<Record<string, unknown>>(apiDevice.metadata, {})
  const capabilities = parseJSON<string[]>(apiDevice.capabilities, [])
  const connection = String(apiDevice.connection || 'usb')

  return {
    id: String(apiDevice.id),
    name: String(apiDevice.name || 'Unknown Device'),
    type,
    protocol: String(apiDevice.protocol || 'unknown'),
    connection: CONNECTION_MAP[connection] || connection.toUpperCase(),
    status: String(apiDevice.status || 'disconnected'),
    capabilities,
    safetyCritical: Boolean(apiDevice.safetyCritical),
    metadata,
    lastSeen: String(apiDevice.lastSeen || new Date().toISOString()),
  }
}

// ─── Map API Activity to Frontend ActivityEntry ───────────────────
export function mapApiActivity(apiActivity: Record<string, unknown>): ActivityEntry {
  const device = apiActivity.device as Record<string, unknown> | undefined

  return {
    id: String(apiActivity.id),
    level: String(apiActivity.level || 'info'),
    category: String(apiActivity.category || 'system'),
    message: String(apiActivity.message || ''),
    timestamp: String(apiActivity.createdAt || apiActivity.timestamp || new Date().toISOString()),
    deviceId: String(apiActivity.deviceId || device?.id || ''),
    deviceName: String(apiActivity.deviceName || device?.name || ''),
  }
}

// ─── Map API Command to Frontend CommandEntry ─────────────────────
export function mapApiCommand(apiCommand: Record<string, unknown>): CommandEntry {
  return {
    id: String(apiCommand.id),
    action: String(apiCommand.action || ''),
    status: String(apiCommand.status || 'pending'),
    latency: typeof apiCommand.latency === 'number' ? apiCommand.latency : undefined,
    result: apiCommand.result ? String(apiCommand.result) : undefined,
    error: apiCommand.error ? String(apiCommand.error) : undefined,
    timestamp: String(apiCommand.createdAt || new Date().toISOString()),
  }
}

// ─── Get Key Metrics from Device Metadata ─────────────────────────
export function getDeviceMetrics(device: Device): { label: string; value: string; unit?: string }[] {
  const md = device.metadata
  const metrics: { label: string; value: string; unit?: string }[] = []

  switch (device.type) {
    case 'humanoid': {
      if (md.battery !== undefined) metrics.push({ label: 'Battery', value: String(md.battery), unit: '%' })
      if (md.position) {
        const pos = md.position as Record<string, unknown>
        metrics.push({ label: 'Position', value: `(${pos.x || 0}, ${pos.y || 0})` })
      }
      if (md.model) metrics.push({ label: 'Model', value: String(md.model) })
      break
    }
    case 'drone': {
      if (md.battery !== undefined) metrics.push({ label: 'Battery', value: String(md.battery), unit: '%' })
      if (md.altitude !== undefined) metrics.push({ label: 'Altitude', value: String(md.altitude), unit: 'm' })
      if (md.gps) {
        const gps = md.gps as Record<string, unknown>
        metrics.push({ label: 'GPS', value: gps.lat ? 'Locked' : 'Searching' })
      }
      if (md.maxSpeed) metrics.push({ label: 'Max Speed', value: String(md.maxSpeed) })
      break
    }
    case 'printer_3d': {
      if (md.nozzleTemp !== undefined) metrics.push({ label: 'Hotend', value: String(md.nozzleTemp), unit: '°C' })
      if (md.bedTemp !== undefined) metrics.push({ label: 'Bed', value: String(md.bedTemp), unit: '°C' })
      if (md.progress !== undefined) metrics.push({ label: 'Progress', value: String(md.progress), unit: '%' })
      if (md.firmware) metrics.push({ label: 'Firmware', value: String(md.firmware) })
      break
    }
    case 'camera': {
      const settings = (md.settings || md) as Record<string, unknown>
      if (settings.iso) metrics.push({ label: 'ISO', value: String(settings.iso) })
      if (settings.shutter) metrics.push({ label: 'Shutter', value: String(settings.shutter) })
      if (settings.aperture) metrics.push({ label: 'Aperture', value: String(settings.aperture) })
      if (md.battery) metrics.push({ label: 'Battery', value: String(md.battery), unit: '%' })
      break
    }
    case 'phone': {
      if (md.battery !== undefined) metrics.push({ label: 'Battery', value: String(md.battery), unit: '%' })
      if (md.screenOn !== undefined) metrics.push({ label: 'Screen', value: md.screenOn ? 'On' : 'Off' })
      if (md.model) metrics.push({ label: 'Model', value: String(md.model) })
      break
    }
    case 'iot': {
      if (md.entities !== undefined) metrics.push({ label: 'Entities', value: String(md.entities) })
      if (md.version) metrics.push({ label: 'Version', value: String(md.version) })
      if (md.url) metrics.push({ label: 'URL', value: String(md.url) })
      break
    }
    case 'arm': {
      if (md.payload) metrics.push({ label: 'Payload', value: String(md.payload) })
      if (md.reach) metrics.push({ label: 'Reach', value: String(md.reach) })
      if (md.gripperType) metrics.push({ label: 'Gripper', value: String(md.gripperType) })
      break
    }
    case 'cnc': {
      if (md.spindleRpm !== undefined) metrics.push({ label: 'Spindle', value: String(md.spindleRpm), unit: 'RPM' })
      if (md.position) {
        const pos = md.position as Record<string, unknown>
        metrics.push({ label: 'Position', value: `(${pos.x || 0}, ${pos.y || 0})` })
      }
      break
    }
    case 'laser': {
      if (md.power !== undefined) metrics.push({ label: 'Power', value: String(md.power), unit: 'W' })
      if (md.speed !== undefined) metrics.push({ label: 'Speed', value: String(md.speed) })
      break
    }
    case 'agv': {
      if (md.battery !== undefined) metrics.push({ label: 'Battery', value: String(md.battery), unit: '%' })
      if (md.position) {
        const pos = md.position as Record<string, unknown>
        metrics.push({ label: 'Position', value: `(${pos.x || 0}, ${pos.y || 0})` })
      }
      break
    }
    case 'sensor': {
      const lastReading = md.lastReading as Record<string, unknown> | undefined
      if (lastReading?.temperature) metrics.push({ label: 'Temp', value: String(lastReading.temperature) })
      if (lastReading?.humidity) metrics.push({ label: 'Humidity', value: String(lastReading.humidity) })
      if (md.type) metrics.push({ label: 'Type', value: String(md.type) })
      break
    }
  }

  return metrics.slice(0, 4)
}
