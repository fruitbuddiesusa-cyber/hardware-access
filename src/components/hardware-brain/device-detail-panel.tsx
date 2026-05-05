'use client'

import { useState } from 'react'
import {
  Camera,
  Printer,
  Joystick,
  Monitor,
  Cpu,
  Battery,
  Thermometer,
  MapPin,
  Activity,
  Play,
  Pause,
  Square,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Clock,
  Hash,
  Wifi,
  Usb,
  Bluetooth,
  ThermometerSun,
  FileText,
  Grab,
  CircuitBoard,
} from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useHardwareStore } from '@/store/hardware-store'
import type { Device, DeviceType } from '@/store/hardware-store'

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

const statusColors: Record<string, string> = {
  connected: 'bg-emerald-400',
  busy: 'bg-amber-400',
  disconnected: 'bg-red-400',
  error: 'bg-red-500',
}

const statusBadge: Record<string, string> = {
  connected: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  busy: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  disconnected: 'border-red-500/30 bg-red-500/10 text-red-400',
  error: 'border-red-500/30 bg-red-500/10 text-red-400',
}

const statusLabel: Record<string, string> = {
  connected: 'Online',
  busy: 'Busy',
  disconnected: 'Offline',
  error: 'Error',
}

const connectionIconMap: Record<string, React.ReactNode> = {
  USB: <Usb className="w-3.5 h-3.5" />,
  WiFi: <Wifi className="w-3.5 h-3.5" />,
  BT: <Bluetooth className="w-3.5 h-3.5" />,
}

function getDeviceIcon(device: Device): React.ReactNode {
  if (device._apiType && apiTypeIconMap[device._apiType]) {
    return apiTypeIconMap[device._apiType]
  }
  return deviceIconMap[device.type]
}

export function DeviceDetailPanel() {
  const { selectedDevice, selectDevice } = useHardwareStore()

  if (!selectedDevice) return null

  return (
    <DeviceDetailPanelInner
      key={selectedDevice.id}
      device={selectedDevice}
      selectDevice={selectDevice}
    />
  )
}

function DeviceDetailPanelInner({
  device: selectedDevice,
  selectDevice,
}: {
  device: NonNullable<ReturnType<typeof useHardwareStore>['selectedDevice']>
  selectDevice: (device: null) => void
}) {
  const { updateDevice, addActivity } = useHardwareStore()
  const [localAltitude, setLocalAltitude] = useState(selectedDevice.altitude || 50)
  const [localHotend, setLocalHotend] = useState(selectedDevice.targetHotendTemp || 200)
  const [localBed, setLocalBed] = useState(selectedDevice.targetBedTemp || 60)

  const device = selectedDevice
  const isConnected = device.status === 'connected' || device.status === 'busy'
  const deviceColor = device.color || '#10B981'

  const executeAction = async (action: string, params?: Record<string, unknown>) => {
    addActivity({
      id: crypto.randomUUID(),
      type: 'pending',
      message: `Executing ${action} on ${device.name}...`,
      timestamp: new Date().toISOString(),
      deviceId: device.id,
      deviceName: device.name,
      action,
    })

    try {
      const res = await fetch(`/api/devices/${device.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, params }),
      })

      if (res.ok) {
        const data = await res.json()
        addActivity({
          id: crypto.randomUUID(),
          type: 'success',
          message: data.data?.message || `${action} executed on ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
          action,
        })
      } else {
        addActivity({
          id: crypto.randomUUID(),
          type: 'failed',
          message: `Failed to ${action} on ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
          action,
        })
      }
    } catch {
      addActivity({
        id: crypto.randomUUID(),
        type: 'failed',
        message: `Network error: ${action} on ${device.name}`,
        timestamp: new Date().toISOString(),
        deviceId: device.id,
        deviceName: device.name,
        action,
      })
    }
  }

  // Determine which control panel to show
  const apiType = device._apiType

  return (
    <Sheet open={!!device} onOpenChange={(open) => !open && selectDevice(null)}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg bg-slate-900 border-slate-700/50 text-white overflow-hidden p-0"
      >
        <SheetHeader className="p-4 pb-3 border-b border-slate-700/50">
          <div className="flex items-center gap-3">
            <div
              className="flex items-center justify-center w-10 h-10 rounded-lg"
              style={{
                backgroundColor: isConnected ? `${deviceColor}33` : 'rgba(51,65,85,0.5)',
                color: isConnected ? deviceColor : '#64748b',
              }}
            >
              {getDeviceIcon(device)}
            </div>
            <div className="flex-1">
              <SheetTitle className="text-white text-base">{device.name}</SheetTitle>
              <SheetDescription className="text-slate-500 text-xs">
                {device.brand}
                {apiType && apiType !== device.type && ` · ${apiType.replace('_', ' ')}`}
              </SheetDescription>
            </div>
            <Badge variant="outline" className={statusBadge[device.status]}>
              <div className={`w-1.5 h-1.5 rounded-full ${statusColors[device.status]} mr-1.5`} />
              {statusLabel[device.status]}
            </Badge>
          </div>

          {/* Device Info Row */}
          <div className="flex items-center gap-3 mt-3 text-xs text-slate-400">
            <div className="flex items-center gap-1">
              {connectionIconMap[device.connectionType]}
              <span>{device.connectionType}</span>
            </div>
            {device.ipAddress && (
              <div className="flex items-center gap-1">
                <Hash className="w-3 h-3" />
                <span>{device.ipAddress}</span>
              </div>
            )}
            {device.firmware && (
              <div className="flex items-center gap-1">
                <Activity className="w-3 h-3" />
                <span>v{device.firmware}</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{new Date(device.lastSeen).toLocaleTimeString()}</span>
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="h-[calc(100vh-12rem)]">
          <div className="p-4 space-y-5">
            {/* Live Metrics */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Live Metrics
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {device.metrics.map((metric, i) => (
                  <div
                    key={i}
                    className="bg-slate-800/50 border border-slate-700/30 rounded-lg p-3"
                  >
                    <div className="text-[10px] text-slate-500 mb-1">{metric.label}</div>
                    <div className="text-lg font-bold text-white">
                      {metric.value}
                      <span className="text-xs text-slate-400 ml-0.5">{metric.unit || ''}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Separator className="bg-slate-700/30" />

            {/* Device-Specific Controls */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Controls
              </h4>

              {/* Camera Controls */}
              {device.type === 'camera' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-500 mb-1 block">ISO</label>
                      <Select
                        value={device.iso || '400'}
                        onValueChange={(v) => updateDevice(device.id, { iso: v })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-slate-800/50 border-slate-700/30 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="100">100</SelectItem>
                          <SelectItem value="200">200</SelectItem>
                          <SelectItem value="400">400</SelectItem>
                          <SelectItem value="800">800</SelectItem>
                          <SelectItem value="1600">1600</SelectItem>
                          <SelectItem value="3200">3200</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500 mb-1 block">Shutter</label>
                      <Select
                        value={device.shutterSpeed || '1/125'}
                        onValueChange={(v) => updateDevice(device.id, { shutterSpeed: v })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-slate-800/50 border-slate-700/30 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="1/30">1/30</SelectItem>
                          <SelectItem value="1/60">1/60</SelectItem>
                          <SelectItem value="1/125">1/125</SelectItem>
                          <SelectItem value="1/250">1/250</SelectItem>
                          <SelectItem value="1/500">1/500</SelectItem>
                          <SelectItem value="1/1000">1/1000</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500 mb-1 block">Aperture</label>
                      <Select
                        value={device.aperture || 'f/5.6'}
                        onValueChange={(v) => updateDevice(device.id, { aperture: v })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-slate-800/50 border-slate-700/30 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-800 border-slate-700">
                          <SelectItem value="f/2.8">f/2.8</SelectItem>
                          <SelectItem value="f/4">f/4</SelectItem>
                          <SelectItem value="f/5.6">f/5.6</SelectItem>
                          <SelectItem value="f/8">f/8</SelectItem>
                          <SelectItem value="f/11">f/11</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="aspect-video bg-slate-800/30 border border-slate-700/30 rounded-lg flex items-center justify-center">
                    <div className="text-center">
                      <Camera className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                      <span className="text-xs text-slate-500">Live View</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      onClick={() => executeAction('capture_photo')}
                      disabled={!isConnected}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                    >
                      <Camera className="w-4 h-4" /> Capture
                    </Button>
                    <Button
                      onClick={() => executeAction(device.capturing ? 'stop_stream' : 'capture_video')}
                      disabled={!isConnected}
                      variant="outline"
                      className="flex-1 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                    >
                      {device.capturing ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {device.capturing ? 'Stop' : 'Video'}
                    </Button>
                  </div>
                </div>
              )}

              {/* 3D Printer Controls */}
              {device.type === 'printer3d' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-slate-400 flex items-center gap-1">
                          <Thermometer className="w-3 h-3 text-red-400" /> Hotend
                        </label>
                        <span className="text-xs text-white font-mono">
                          {device.hotendTemp || 0}°C / {localHotend}°C
                        </span>
                      </div>
                      <Slider
                        value={[localHotend]}
                        onValueChange={(v) => setLocalHotend(v[0])}
                        min={0}
                        max={300}
                        step={5}
                        className="py-1"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-slate-400 flex items-center gap-1">
                          <Thermometer className="w-3 h-3 text-amber-400" /> Bed
                        </label>
                        <span className="text-xs text-white font-mono">
                          {device.bedTemp || 0}°C / {localBed}°C
                        </span>
                      </div>
                      <Slider
                        value={[localBed]}
                        onValueChange={(v) => setLocalBed(v[0])}
                        min={0}
                        max={120}
                        step={5}
                        className="py-1"
                      />
                    </div>
                    <Button
                      onClick={() => executeAction('temperature', { target: 'nozzle', temperature: localHotend })}
                      disabled={!isConnected}
                      size="sm"
                      variant="outline"
                      className="w-full border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                    >
                      Set Temperatures
                    </Button>
                  </div>

                  {(device.printing || device.paused) && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-slate-400">Print Progress</label>
                        <span className="text-xs text-white font-mono">{device.printProgress || 0}%</span>
                      </div>
                      <Progress value={device.printProgress || 0} className="h-2 bg-slate-700" />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <div className="text-[10px] text-slate-500">X</div>
                      <div className="text-sm font-mono text-white">{device.posX?.toFixed(1) || '0.0'}</div>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <div className="text-[10px] text-slate-500">Y</div>
                      <div className="text-sm font-mono text-white">{device.posY?.toFixed(1) || '0.0'}</div>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <div className="text-[10px] text-slate-500">Z</div>
                      <div className="text-sm font-mono text-white">{device.posZ?.toFixed(1) || '0.0'}</div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {!device.printing ? (
                      <Button
                        onClick={() => executeAction('start_print')}
                        disabled={!isConnected}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                      >
                        <Play className="w-4 h-4" /> Print
                      </Button>
                    ) : (
                      <Button
                        onClick={() => executeAction(device.paused ? 'resume' : 'pause')}
                        disabled={!isConnected}
                        variant="outline"
                        className="flex-1 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                      >
                        {device.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                        {device.paused ? 'Resume' : 'Pause'}
                      </Button>
                    )}
                    <Button
                      onClick={() => executeAction('cancel')}
                      disabled={!isConnected || (!device.printing && !device.paused)}
                      variant="outline"
                      className="flex-1 border-red-500/30 text-red-400 hover:bg-red-500/10 gap-2"
                    >
                      <Square className="w-4 h-4" /> Cancel
                    </Button>
                  </div>

                  <Button
                    onClick={() => executeAction('home')}
                    disabled={!isConnected}
                    variant="outline"
                    size="sm"
                    className="w-full border-slate-600/50 text-slate-400 hover:bg-slate-700/50 gap-2"
                  >
                    <RotateCcw className="w-3 h-3" /> Home All Axes
                  </Button>
                </div>
              )}

              {/* Drone Controls */}
              {device.type === 'drone' && (
                <div className="space-y-4">
                  {(device.gpsLat !== undefined && device.gpsLng !== undefined) && (
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <MapPin className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs font-medium text-slate-300">GPS Position</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] text-slate-500">Latitude</span>
                          <div className="text-sm font-mono text-white">{device.gpsLat.toFixed(6)}</div>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500">Longitude</span>
                          <div className="text-sm font-mono text-white">{device.gpsLng.toFixed(6)}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-400">Target Altitude</label>
                      <span className="text-xs text-white font-mono">{localAltitude}m</span>
                    </div>
                    <Slider
                      value={[localAltitude]}
                      onValueChange={(v) => setLocalAltitude(v[0])}
                      min={0}
                      max={200}
                      step={5}
                      className="py-1"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <Battery className="w-3 h-3 text-emerald-400 mx-auto mb-1" />
                      <div className="text-sm font-bold text-white">{device.battery || 0}%</div>
                      <div className="text-[10px] text-slate-500">Battery</div>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <ArrowUp className="w-3 h-3 text-amber-400 mx-auto mb-1" />
                      <div className="text-sm font-bold text-white">{device.altitude || 0}m</div>
                      <div className="text-[10px] text-slate-500">Altitude</div>
                    </div>
                    <div className="bg-slate-800/50 border border-slate-700/30 rounded p-2 text-center">
                      <Activity className="w-3 h-3 text-sky-400 mx-auto mb-1" />
                      <div className="text-sm font-bold text-white">{device.speed || 0}</div>
                      <div className="text-[10px] text-slate-500">m/s</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {!device.flying ? (
                      <Button
                        onClick={() => executeAction('takeoff', { altitude: localAltitude })}
                        disabled={!isConnected}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                      >
                        <ArrowUp className="w-4 h-4" /> Takeoff
                      </Button>
                    ) : (
                      <Button
                        onClick={() => executeAction('land')}
                        disabled={!isConnected}
                        variant="outline"
                        className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                      >
                        <ArrowDown className="w-4 h-4" /> Land
                      </Button>
                    )}
                    <Button
                      onClick={() => executeAction('return')}
                      disabled={!isConnected || !device.flying}
                      variant="outline"
                      className="border-slate-600/50 text-slate-400 hover:bg-slate-700/50 gap-2"
                    >
                      <RotateCcw className="w-4 h-4" /> Return
                    </Button>
                  </div>

                  <Button
                    onClick={() => executeAction('capture')}
                    disabled={!isConnected}
                    variant="outline"
                    className="w-full border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 gap-2"
                  >
                    <Camera className="w-4 h-4" /> Aerial Capture
                  </Button>
                </div>
              )}

              {/* Webcam Controls */}
              {device.type === 'webcam' && (
                <div className="space-y-4">
                  <div className="aspect-video bg-slate-800/30 border border-slate-700/30 rounded-lg flex items-center justify-center">
                    <div className="text-center">
                      <Monitor className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                      <span className="text-xs text-slate-500">Webcam Feed</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => executeAction('capture_photo')}
                      disabled={!isConnected}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                    >
                      <Camera className="w-4 h-4" /> Snapshot
                    </Button>
                    <Button
                      onClick={() => executeAction('start_stream')}
                      disabled={!isConnected}
                      variant="outline"
                      className="flex-1 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                    >
                      <Play className="w-4 h-4" /> Stream
                    </Button>
                  </div>
                </div>
              )}

              {/* Sensor Controls (via _apiType) */}
              {device.type === 'generic' && apiType === 'sensor' && (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <Button
                      onClick={() => executeAction('read')}
                      disabled={!isConnected}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                    >
                      <ThermometerSun className="w-4 h-4" /> Read Sensor
                    </Button>
                    <Button
                      onClick={() => executeAction('calibrate')}
                      disabled={!isConnected}
                      variant="outline"
                      className="flex-1 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                    >
                      Calibrate
                    </Button>
                  </div>
                </div>
              )}

              {/* Microcontroller Controls (via _apiType) */}
              {device.type === 'generic' && apiType === 'microcontroller' && (
                <div className="space-y-4">
                  <Button
                    onClick={() => executeAction('status')}
                    disabled={!isConnected}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                  >
                    <CircuitBoard className="w-4 h-4" /> Check Status
                  </Button>
                  <Button
                    onClick={() => executeAction('upload_code')}
                    disabled={!isConnected}
                    variant="outline"
                    className="w-full border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                  >
                    Upload Code
                  </Button>
                </div>
              )}

              {/* Robot Arm Controls (via _apiType) */}
              {device.type === 'generic' && apiType === 'robot_arm' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      onClick={() => executeAction('grab')}
                      disabled={!isConnected}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                    >
                      <Grab className="w-4 h-4" /> Grab
                    </Button>
                    <Button
                      onClick={() => executeAction('release')}
                      disabled={!isConnected}
                      variant="outline"
                      className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                    >
                      Release
                    </Button>
                    <Button
                      onClick={() => executeAction('home')}
                      disabled={!isConnected}
                      variant="outline"
                      className="border-slate-600/50 text-slate-400 hover:bg-slate-700/50 gap-2"
                    >
                      <RotateCcw className="w-4 h-4" /> Home
                    </Button>
                  </div>
                  <Button
                    onClick={() => executeAction('move', { joint: 'all' })}
                    disabled={!isConnected}
                    variant="outline"
                    className="w-full border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 gap-2"
                  >
                    Move Arm
                  </Button>
                </div>
              )}

              {/* Printer Controls (via _apiType) */}
              {device.type === 'generic' && apiType === 'printer' && (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <Button
                      onClick={() => executeAction('print')}
                      disabled={!isConnected}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2"
                    >
                      <FileText className="w-4 h-4" /> Print
                    </Button>
                    <Button
                      onClick={() => executeAction('scan')}
                      disabled={!isConnected}
                      variant="outline"
                      className="flex-1 border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-2"
                    >
                      Scan
                    </Button>
                  </div>
                  <Button
                    onClick={() => executeAction('status')}
                    disabled={!isConnected}
                    variant="outline"
                    className="w-full border-slate-600/50 text-slate-400 hover:bg-slate-700/50 gap-2"
                  >
                    <Activity className="w-4 h-4" /> Check Status
                  </Button>
                </div>
              )}

              {/* Generic Controls (no specific _apiType) */}
              {device.type === 'generic' && !apiType && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-slate-800/50 border border-slate-700/30 rounded-lg p-4">
                    <div>
                      <div className="text-sm font-medium text-white">Power</div>
                      <div className="text-xs text-slate-500">{device.powerOn ? 'Device is ON' : 'Device is OFF'}</div>
                    </div>
                    <Switch
                      checked={device.powerOn || false}
                      onCheckedChange={(checked) => executeAction(checked ? 'on' : 'off')}
                      disabled={device.status === 'disconnected'}
                    />
                  </div>
                  <Button
                    onClick={() => executeAction('status')}
                    disabled={!isConnected}
                    variant="outline"
                    className="w-full border-slate-600/50 text-slate-400 hover:bg-slate-700/50 gap-2"
                  >
                    <Activity className="w-4 h-4" /> Check Status
                  </Button>
                </div>
              )}
            </div>

            <Separator className="bg-slate-700/30" />

            {/* Device Info */}
            <div>
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Device Info
              </h4>
              <div className="space-y-2 text-xs">
                {device.ipAddress && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">IP / Port</span>
                    <span className="text-slate-300 font-mono">{device.ipAddress}</span>
                  </div>
                )}
                {device.firmware && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Firmware</span>
                    <span className="text-slate-300 font-mono">{device.firmware}</span>
                  </div>
                )}
                {apiType && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Type</span>
                    <span className="text-slate-300">{apiType.replace('_', ' ')}</span>
                  </div>
                )}
                {device.capabilities && device.capabilities.length > 0 && (
                  <div>
                    <span className="text-slate-500">Capabilities</span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {device.capabilities.map((cap, i) => (
                        <Badge key={i} variant="outline" className="text-[10px] border-slate-600/50 text-slate-400">
                          {cap}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
