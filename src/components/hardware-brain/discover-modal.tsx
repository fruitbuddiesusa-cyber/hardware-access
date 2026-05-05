'use client'

/* Discover Modal - scan and connect devices */

import { useState } from 'react'
import {
  Bot, Plane, Printer, Camera, Smartphone, Home, Grab, Cog, Zap, Truck, Thermometer,
  Usb, Wifi, Bluetooth, EthernetPort, Plus, Loader2, Radar,
} from 'lucide-react'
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
import { useHardwareStore, DEVICE_CONFIG, STATUS_CONFIG } from '@/store/hardware-store'
import type { Device } from '@/store/hardware-store'
import { mapApiDevice } from '@/lib/api-mapper'

const ICON_COMPONENTS: Record<string, React.ComponentType<{ className?: string }>> = {
  Bot, Plane, Printer, Camera, Smartphone, Home, Grab, Cog, Zap, Truck, Thermometer,
}

function getDeviceIcon(type: string) {
  const config = DEVICE_CONFIG[type]
  const iconName = config?.icon || 'Zap'
  const IconComp = ICON_COMPONENTS[iconName] || Zap
  return <IconComp className="w-5 h-5" />
}

const CONNECTION_ICON_MAP: Record<string, React.ReactNode> = {
  USB: <Usb className="w-3 h-3" />,
  WiFi: <Wifi className="w-3 h-3" />,
  BT: <Bluetooth className="w-3 h-3" />,
  Ethernet: <EthernetPort className="w-3 h-3" />,
}

export function DiscoverModal() {
  const {
    showDiscoverModal,
    setShowDiscoverModal,
    isDiscovering,
    discoverResults,
    addDevice,
    addActivity,
  } = useHardwareStore()
  const [connectingId, setConnectingId] = useState<string | null>(null)

  const handleConnect = async (device: Device) => {
    setConnectingId(device.id)

    const apiPayload = {
      name: device.name,
      type: device.type,
      protocol: device.protocol,
      connection: device.connection.toLowerCase(),
      status: 'connected',
      capabilities: JSON.stringify(device.capabilities || []),
      safetyCritical: device.safetyCritical,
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
          addDevice({ ...device, status: 'connected' })
        }
        addActivity({
          id: crypto.randomUUID(),
          level: 'info',
          category: 'device',
          message: `Connected to ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
      } else {
        addDevice({ ...device, status: 'connected' })
        addActivity({
          id: crypto.randomUUID(),
          level: 'info',
          category: 'device',
          message: `Connected to ${device.name} (local)`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
      }
    } catch {
      addDevice({ ...device, status: 'connected' })
      addActivity({
        id: crypto.randomUUID(),
        level: 'warning',
        category: 'device',
        message: `Added ${device.name} locally (API unavailable)`,
        timestamp: new Date().toISOString(),
        deviceId: device.id,
        deviceName: device.name,
      })
    } finally {
      setConnectingId(null)
    }
  }

  return (
    <Dialog open={showDiscoverModal} onOpenChange={setShowDiscoverModal}>
      <DialogContent className="bg-[#0a0f1e] border-slate-700/50 text-white max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-white flex items-center gap-2">
            {isDiscovering ? (
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
            ) : (
              <Radar className="w-4 h-4 text-emerald-400" />
            )}
            Discovered Devices
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            {isDiscovering
              ? 'Scanning network for devices...'
              : discoverResults.length > 0
                ? `Found ${discoverResults.length} device(s) on your network`
                : 'No new devices found. Try scanning again.'}
          </DialogDescription>
        </DialogHeader>

        {isDiscovering && (
          <div className="flex flex-col items-center py-8">
            <div className="relative">
              <div className="flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/25">
                <Radar className="w-8 h-8 text-emerald-400 animate-spin" />
              </div>
              <div className="absolute inset-0 rounded-full border border-emerald-400/30 scan-ring" />
            </div>
            <p className="text-sm text-slate-400 mt-4">Scanning for devices...</p>
          </div>
        )}

        {!isDiscovering && (
          <ScrollArea className="max-h-80">
            <div className="space-y-2 py-2">
              {discoverResults.length === 0 && (
                <div className="flex flex-col items-center py-6 text-slate-500">
                  <Radar className="w-8 h-8 mb-2 text-slate-600" />
                  <p className="text-sm">No devices discovered</p>
                  <p className="text-xs text-slate-600 mt-1">Click &quot;Discover&quot; in the header to scan</p>
                </div>
              )}
              {discoverResults.map((device) => {
                const config = DEVICE_CONFIG[device.type] || { icon: 'Zap', color: '#64748b', label: device.type }
                const statusConfig = STATUS_CONFIG[device.status] || STATUS_CONFIG.disconnected
                const isConnected = device.status === 'connected' || device.status === 'busy'
                const deviceColor = config.color

                return (
                  <div
                    key={device.id}
                    className="flex items-center gap-3 p-3 bg-slate-800/30 border border-slate-700/30 rounded-lg"
                  >
                    <div
                      className="flex items-center justify-center w-9 h-9 rounded-lg"
                      style={{ backgroundColor: `${deviceColor}22`, color: deviceColor }}
                    >
                      {getDeviceIcon(device.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium text-white truncate">{device.name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge
                          variant="outline"
                          className="text-[10px] border-current/30 px-1.5 py-0 h-4"
                          style={{ color: deviceColor, borderColor: `${deviceColor}40`, backgroundColor: `${deviceColor}15` }}
                        >
                          {config.label}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-[10px] border-slate-600/50 text-slate-400 gap-1 px-1.5 py-0 h-4"
                        >
                          {CONNECTION_ICON_MAP[device.connection] || <Wifi className="w-3 h-3" />}
                          {device.connection}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-[10px] border-slate-600/50 text-slate-400 px-1.5 py-0 h-4"
                        >
                          {device.protocol}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${statusConfig.dotClass}`} />
                      <Button
                        size="sm"
                        onClick={() => handleConnect(device)}
                        disabled={isConnected || connectingId === device.id}
                        className={`gap-1.5 text-xs ${
                          isConnected
                            ? 'bg-slate-700 text-slate-400'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {connectingId === device.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        {isConnected ? 'Added' : 'Connect'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  )
}
