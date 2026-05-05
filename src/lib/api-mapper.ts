'use client'

import type { Device, DeviceType, ConnectionType, DeviceMetric } from '@/store/hardware-store'

// Map backend device type to frontend DeviceType
function mapDeviceType(type: string): DeviceType {
  const typeMap: Record<string, DeviceType> = {
    camera: 'camera',
    printer_3d: 'printer3d',
    drone: 'drone',
    webcam: 'webcam',
    microcontroller: 'generic',
    sensor: 'generic',
    robot_arm: 'generic',
    printer: 'generic',
    generic: 'generic',
  }
  return typeMap[type] || 'generic'
}

// Map backend connection type to frontend ConnectionType
function mapConnectionType(connection: string): ConnectionType {
  const connMap: Record<string, ConnectionType> = {
    usb: 'USB',
    bluetooth: 'BT',
    wifi: 'WiFi',
    serial: 'USB',
  }
  return connMap[connection] || 'USB'
}

// Extract metrics from device metadata based on type
function extractMetrics(type: string, metadata: Record<string, unknown>, battery?: string | null): DeviceMetric[] {
  const metrics: DeviceMetric[] = []

  if (battery) {
    metrics.push({ label: 'Battery', value: battery.replace('%', ''), unit: '%' })
  }

  switch (type) {
    case 'camera': {
      const settings = (metadata.settings || metadata) as Record<string, unknown>
      if (settings?.iso) metrics.push({ label: 'ISO', value: settings.iso as string })
      if (settings?.shutter) metrics.push({ label: 'Shutter', value: settings.shutter as string })
      if (settings?.aperture) metrics.push({ label: 'Aperture', value: settings.aperture as string })
      if (metadata.sensor) metrics.push({ label: 'Sensor', value: metadata.sensor as string })
      break
    }
    case 'printer_3d': {
      const md = metadata as Record<string, unknown>
      if (md.nozzleTemp !== undefined) metrics.push({ label: 'Hotend', value: md.nozzleTemp as number, unit: '°C' })
      if (md.bedTemp !== undefined) metrics.push({ label: 'Bed', value: md.bedTemp as number, unit: '°C' })
      if (md.firmware) metrics.push({ label: 'Firmware', value: md.firmware as string })
      if (md.filament) metrics.push({ label: 'Filament', value: md.filament as string })
      break
    }
    case 'drone': {
      const md = metadata as Record<string, unknown>
      if (md.altitude !== undefined) metrics.push({ label: 'Altitude', value: md.altitude as number, unit: 'm' })
      if (md.maxSpeed) metrics.push({ label: 'Max Speed', value: md.maxSpeed as string })
      if (md.flightMode) metrics.push({ label: 'Mode', value: md.flightMode as string })
      const gps = md.gps as Record<string, unknown> | undefined
      if (gps) metrics.push({ label: 'GPS', value: gps.lat ? 'Locked' : 'Searching' })
      break
    }
    case 'webcam': {
      const md = metadata as Record<string, unknown>
      if (md.resolution) metrics.push({ label: 'Resolution', value: md.resolution as string })
      if (md.frameRate) metrics.push({ label: 'FPS', value: md.frameRate as string })
      if (md.autofocus !== undefined) metrics.push({ label: 'Focus', value: md.autofocus ? 'Auto' : 'Manual' })
      break
    }
    case 'microcontroller': {
      const md = metadata as Record<string, unknown>
      if (md.processor) metrics.push({ label: 'CPU', value: md.processor as string })
      if (md.currentSketch) metrics.push({ label: 'Sketch', value: md.currentSketch as string })
      if (md.digitalPins) metrics.push({ label: 'Pins', value: md.digitalPins as number })
      break
    }
    case 'sensor': {
      const md = metadata as Record<string, unknown>
      const lastReading = md.lastReading as Record<string, unknown> | undefined
      if (lastReading?.temperature) metrics.push({ label: 'Temp', value: lastReading.temperature as string })
      if (lastReading?.humidity) metrics.push({ label: 'Humidity', value: lastReading.humidity as string })
      if (md.type) metrics.push({ label: 'Type', value: md.type as string })
      break
    }
    case 'robot_arm': {
      const md = metadata as Record<string, unknown>
      if (md.payload) metrics.push({ label: 'Payload', value: md.payload as string })
      if (md.reach) metrics.push({ label: 'Reach', value: md.reach as string })
      if (md.gripperType) metrics.push({ label: 'Gripper', value: md.gripperType as string })
      break
    }
    case 'printer': {
      const md = metadata as Record<string, unknown>
      if (md.tonerLevel) metrics.push({ label: 'Toner', value: md.tonerLevel as string })
      if (md.type) metrics.push({ label: 'Type', value: md.type as string })
      if (md.totalPages) metrics.push({ label: 'Pages', value: md.totalPages as number })
      break
    }
  }

  return metrics.slice(0, 4) // Max 4 metrics
}

// Parse capabilities from JSON string
function parseCapabilities(capabilitiesStr: string): string[] {
  try {
    return JSON.parse(capabilitiesStr || '[]')
  } catch {
    return []
  }
}

// Parse metadata from JSON string
function parseMetadata(metadataStr: string): Record<string, unknown> {
  try {
    return JSON.parse(metadataStr || '{}')
  } catch {
    return {}
  }
}

// Map API device to frontend Device
export function mapApiDevice(apiDevice: Record<string, unknown>): Device {
  const type = apiDevice.type as string
  const metadata = parseMetadata(apiDevice.metadata as string)
  const capabilities = parseCapabilities(apiDevice.capabilities as string)
  const connection = mapConnectionType(apiDevice.connection as string)

  const device: Device = {
    id: apiDevice.id as string,
    name: apiDevice.name as string,
    brand: apiDevice.brand as string || 'Unknown',
    type: mapDeviceType(type),
    status: (apiDevice.status as Device['status']) || 'disconnected',
    connectionType: connection,
    metrics: extractMetrics(type, metadata, apiDevice.battery as string | null),
    lastSeen: apiDevice.lastSeen as string || new Date().toISOString(),
    capabilities,
    // Use port as IP if it looks like an IP
    ipAddress: (apiDevice.port as string)?.match(/^\d+\.\d+\.\d+\.\d+$/) ? apiDevice.port as string : undefined,
    // Map icon/color from API
    icon: apiDevice.icon as string,
    color: apiDevice.color as string,
    // Original API type for reference
    _apiType: type,
    _rawMetadata: metadata,
  }

  // Camera specific
  if (type === 'camera') {
    const settings = (metadata.settings || {}) as Record<string, unknown>
    device.iso = settings.iso as string || '400'
    device.shutterSpeed = settings.shutter as string || '1/125'
    device.aperture = settings.aperture as string || 'f/5.6'
    device.capturing = false
  }

  // 3D Printer specific
  if (type === 'printer_3d') {
    device.hotendTemp = (metadata.nozzleTemp as number) || 28
    device.bedTemp = (metadata.bedTemp as number) || 25
    device.targetHotendTemp = 210
    device.targetBedTemp = 60
    device.printing = metadata.currentJob !== null && metadata.currentJob !== undefined
    device.paused = false
    device.printProgress = 0
    device.posX = 0
    device.posY = 0
    device.posZ = 0
    device.firmware = metadata.firmware as string
  }

  // Drone specific
  if (type === 'drone') {
    device.battery = apiDevice.battery ? parseInt(apiDevice.battery as string) : 0
    device.altitude = (metadata.altitude as number) || 0
    device.flying = (metadata.armed as boolean) || false
    const gps = metadata.gps as Record<string, number> | undefined
    device.gpsLat = gps?.lat || 0
    device.gpsLng = gps?.lng || 0
    device.speed = 0
    device.heading = 0
  }

  // Webcam specific
  if (type === 'webcam') {
    device.firmware = undefined
  }

  // Generic types (microcontroller, sensor, robot_arm, printer)
  if (['microcontroller', 'sensor', 'robot_arm', 'printer'].includes(type)) {
    device.powerOn = apiDevice.status === 'connected'
    device.firmware = metadata.firmware as string
  }

  return device
}

// Map API activity to frontend ActivityEntry
export function mapApiActivity(apiActivity: Record<string, unknown>) {
  const typeMap: Record<string, 'success' | 'pending' | 'failed' | 'info'> = {
    device_connected: 'success',
    device_disconnected: 'failed',
    command_sent: 'pending',
    command_completed: 'success',
    command_failed: 'failed',
    chat: 'info',
  }

  return {
    id: apiActivity.id as string,
    type: typeMap[apiActivity.type as string] || 'info',
    message: apiActivity.message as string,
    timestamp: apiActivity.createdAt as string,
    deviceId: apiActivity.deviceId as string | undefined,
    deviceName: (apiActivity.device as Record<string, unknown>)?.name as string | undefined,
    action: apiActivity.type as string,
  }
}
