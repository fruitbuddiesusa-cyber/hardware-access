'use client'

import { Camera, Printer, Joystick, Monitor, Cpu, Usb, Wifi, Bluetooth, Plus, ThermometerSun, FileText, Grab, CircuitBoard } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useHardwareStore } from '@/store/hardware-store'
import type { Device, DeviceType, ConnectionType } from '@/store/hardware-store'
import { mapApiDevice } from '@/lib/api-mapper'

const deviceIconMap: Record<DeviceType, React.ReactNode> = {
  camera: <Camera className="w-5 h-5" />,
  printer3d: <Printer className="w-5 h-5" />,
  drone: <Joystick className="w-5 h-5" />,
  webcam: <Monitor className="w-5 h-5" />,
  generic: <Cpu className="w-5 h-5" />,
}

const apiTypeIconMap: Record<string, React.ReactNode> = {
  microcontroller: <CircuitBoard className="w-5 h-5" />,
  sensor: <ThermometerSun className="w-5 h-5" />,
  robot_arm: <Grab className="w-5 h-5" />,
  printer: <FileText className="w-5 h-5" />,
}

const connectionIconMap: Record<ConnectionType, React.ReactNode> = {
  USB: <Usb className="w-3 h-3" />,
  WiFi: <Wifi className="w-3 h-3" />,
  BT: <Bluetooth className="w-3 h-3" />,
}

function getDeviceIcon(device: Device): React.ReactNode {
  if (device._apiType && apiTypeIconMap[device._apiType]) {
    return apiTypeIconMap[device._apiType]
  }
  return deviceIconMap[device.type]
}

export function DiscoverModal() {
  const {
    showDiscoverModal,
    setShowDiscoverModal,
    discoverResults,
    addDevice,
    addActivity,
  } = useHardwareStore()

  const handleConnect = async (device: Device) => {
    // Map to API format
    const connectionMap: Record<ConnectionType, string> = {
      USB: 'usb',
      WiFi: 'wifi',
      BT: 'bluetooth',
    }

    const apiPayload = {
      name: device.name,
      type: device._apiType || device.type,
      brand: device.brand,
      connection: connectionMap[device.connectionType] || 'usb',
      status: 'connected',
      capabilities: device.capabilities || [],
      icon: device.icon || 'Cpu',
      color: device.color || '#10B981',
    }

    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      })

      if (res.ok) {
        const json = await res.json()
        if (json.success && json.data) {
          const mappedDevice = mapApiDevice(json.data as Record<string, unknown>)
          addDevice(mappedDevice)
        } else {
          addDevice(device)
        }
        addActivity({
          id: crypto.randomUUID(),
          type: 'success',
          message: `Connected to ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
          action: 'connect',
        })
      } else {
        addDevice({ ...device, status: 'connected' })
        addActivity({
          id: crypto.randomUUID(),
          type: 'success',
          message: `Connected to ${device.name} (local)`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
          action: 'connect',
        })
      }
    } catch {
      addDevice({ ...device, status: 'connected' })
      addActivity({
        id: crypto.randomUUID(),
        type: 'info',
        message: `Added ${device.name} locally (API unavailable)`,
        timestamp: new Date().toISOString(),
        deviceId: device.id,
        deviceName: device.name,
        action: 'connect',
      })
    }
  }

  return (
    <Dialog open={showDiscoverModal} onOpenChange={setShowDiscoverModal}>
      <DialogContent className="bg-slate-900 border-slate-700/50 text-white max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-white">Discovered Devices</DialogTitle>
          <DialogDescription className="text-slate-400">
            {discoverResults.length > 0
              ? `Found ${discoverResults.length} device(s) on your network`
              : 'No new devices found. Try scanning again.'}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-80">
          <div className="space-y-2 py-2">
            {discoverResults.length === 0 && (
              <div className="flex flex-col items-center py-6 text-slate-500">
                <Cpu className="w-8 h-8 mb-2" />
                <p className="text-sm">No devices discovered</p>
              </div>
            )}
            {discoverResults.map((device) => {
              const deviceColor = device.color || '#10B981'
              return (
                <div
                  key={device.id}
                  className="flex items-center gap-3 p-3 bg-slate-800/50 border border-slate-700/30 rounded-lg"
                >
                  <div
                    className="flex items-center justify-center w-9 h-9 rounded-lg"
                    style={{ backgroundColor: `${deviceColor}33`, color: deviceColor }}
                  >
                    {getDeviceIcon(device)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-medium text-white truncate">{device.name}</h4>
                    <p className="text-xs text-slate-500">{device.brand}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge
                        variant="outline"
                        className="text-[10px] border-slate-600/50 text-slate-400 gap-1 px-1.5 py-0"
                      >
                        {connectionIconMap[device.connectionType]}
                        {device.connectionType}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-slate-600/50 text-slate-400 px-1.5 py-0"
                      >
                        {device._apiType || device.type}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleConnect(device)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Connect
                  </Button>
                </div>
              )
            })}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
