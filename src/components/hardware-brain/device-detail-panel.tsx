'use client'

import { useState, useEffect } from 'react'
import {
  Bot, Plane, Printer, Camera, Smartphone, Home, Grab, Cog, Zap, Truck, Thermometer,
  ShieldAlert, Clock, Activity, Hash, Usb, Wifi, Bluetooth, EthernetPort,
  CheckCircle2, XCircle, Loader2, Settings, Wrench, History,
} from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { useHardwareStore, DEVICE_CONFIG, DEVICE_ACTIONS, STATUS_CONFIG } from '@/store/hardware-store'
import type { Device, CommandEntry } from '@/store/hardware-store'
import { getDeviceMetrics } from '@/lib/api-mapper'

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
  USB: <Usb className="w-3.5 h-3.5" />,
  WiFi: <Wifi className="w-3.5 h-3.5" />,
  BT: <Bluetooth className="w-3.5 h-3.5" />,
  Ethernet: <EthernetPort className="w-3.5 h-3.5" />,
}

const COMMAND_STATUS_CONFIG: Record<string, { icon: React.ReactNode; color: string }> = {
  success: { icon: <CheckCircle2 className="w-3.5 h-3.5" />, color: 'text-emerald-400' },
  failed: { icon: <XCircle className="w-3.5 h-3.5" />, color: 'text-red-400' },
  pending: { icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />, color: 'text-amber-400' },
  running: { icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />, color: 'text-sky-400' },
}

export function DeviceDetailPanel() {
  const { selectedDevice, selectDevice } = useHardwareStore()

  if (!selectedDevice) return null

  return (
    <DeviceDetailPanelInner
      key={selectedDevice.id}
      device={selectedDevice}
      onClose={() => selectDevice(null)}
    />
  )
}

function DeviceDetailPanelInner({ device, onClose }: { device: Device; onClose: () => void }) {
  const { addActivity, updateDevice } = useHardwareStore()
  const [commands, setCommands] = useState<CommandEntry[]>([])
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const config = DEVICE_CONFIG[device.type] || { icon: 'Zap', color: '#64748b', label: device.type }
  const statusConfig = STATUS_CONFIG[device.status] || STATUS_CONFIG.disconnected
  const isConnected = device.status === 'connected' || device.status === 'busy'
  const deviceColor = config.color
  const metrics = getDeviceMetrics(device)
  const actions = DEVICE_ACTIONS[device.type] || []

  // Fetch command history
  useEffect(() => {
    const fetchCommands = async () => {
      try {
        const res = await fetch(`/api/devices/${device.id}`)
        if (res.ok) {
          const data = await res.json()
          if (data.success && data.data?.commands) {
            setCommands(
              data.data.commands.map((c: Record<string, unknown>) => ({
                id: String(c.id),
                action: String(c.action || ''),
                status: String(c.status || 'pending'),
                latency: typeof c.latency === 'number' ? c.latency : undefined,
                result: c.result ? String(c.result) : undefined,
                error: c.error ? String(c.error) : undefined,
                timestamp: String(c.createdAt || new Date().toISOString()),
              }))
            )
          }
        }
      } catch {
        // Commands not available
      }
    }
    fetchCommands()
  }, [device.id])

  const executeAction = async (action: string, params?: Record<string, unknown>) => {
    setActionLoading(action)
    addActivity({
      id: crypto.randomUUID(),
      level: 'info',
      category: 'device',
      message: `Executing ${action} on ${device.name}...`,
      timestamp: new Date().toISOString(),
      deviceId: device.id,
      deviceName: device.name,
    })

    try {
      const res = await fetch(`/api/devices/${device.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, params }),
      })

      if (res.ok) {
        const data = await res.json()
        const success = data.success
        addActivity({
          id: crypto.randomUUID(),
          level: success ? 'info' : 'error',
          category: 'device',
          message: success
            ? (data.data?.result?.message || `${action} executed on ${device.name}`)
            : `${action} failed on ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
        // Update device status if emergency_stop
        if (action === 'emergency_stop' && success) {
          updateDevice(device.id, { status: 'disconnected' })
        }
      } else {
        addActivity({
          id: crypto.randomUUID(),
          level: 'error',
          category: 'device',
          message: `Failed to ${action} on ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
      }
    } catch {
      addActivity({
        id: crypto.randomUUID(),
        level: 'error',
        category: 'device',
        message: `Network error: ${action} on ${device.name}`,
        timestamp: new Date().toISOString(),
        deviceId: device.id,
        deviceName: device.name,
      })
    } finally {
      setActionLoading(null)
    }
  }

  return (
    <Sheet open={!!device} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg bg-[#0a0f1e] border-slate-700/50 text-white overflow-hidden p-0"
      >
        {/* Header */}
        <SheetHeader className="p-4 pb-3 border-b border-slate-700/50 bg-[#0f172a]/80">
          <div className="flex items-center gap-3">
            <div
              className="flex items-center justify-center w-10 h-10 rounded-lg"
              style={{
                backgroundColor: isConnected ? `${deviceColor}22` : 'rgba(51,65,85,0.3)',
                color: isConnected ? deviceColor : '#475569',
              }}
            >
              {getDeviceIcon(device.type)}
            </div>
            <div className="flex-1">
              <SheetTitle className="text-white text-base">{device.name}</SheetTitle>
              <SheetDescription className="text-slate-500 text-xs">
                {config.label} · {device.protocol}
              </SheetDescription>
            </div>
            <Badge variant="outline" className={`${statusConfig.dotClass.replace('bg-', 'border-').replace('400', '500/30')} bg-transparent text-xs`} style={{ color: statusConfig.color, borderColor: `${statusConfig.color}40` }}>
              <div className={`w-1.5 h-1.5 rounded-full ${statusConfig.dotClass} mr-1.5`} />
              {statusConfig.label}
            </Badge>
          </div>

          {/* Info Row */}
          <div className="flex items-center gap-3 mt-3 text-xs text-slate-400">
            <div className="flex items-center gap-1">
              {CONNECTION_ICON_MAP[device.connection] || <Wifi className="w-3.5 h-3.5" />}
              <span>{device.connection}</span>
            </div>
            <div className="flex items-center gap-1">
              <Hash className="w-3 h-3" />
              <span>{device.id.slice(0, 8)}</span>
            </div>
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{new Date(device.lastSeen).toLocaleTimeString()}</span>
            </div>
            {device.safetyCritical && (
              <div className="flex items-center gap-1 text-amber-400">
                <ShieldAlert className="w-3 h-3" />
                <span>Safety</span>
              </div>
            )}
          </div>
        </SheetHeader>

        {/* Tabs */}
        <Tabs defaultValue="overview" className="flex flex-col h-[calc(100vh-10rem)]">
          <TabsList className="w-full justify-start bg-transparent border-b border-slate-700/50 rounded-none px-4 h-9 gap-0">
            <TabsTrigger
              value="overview"
              className="data-[state=active]:bg-transparent data-[state=active]:text-emerald-400 data-[state=active]:border-b-2 data-[state=active]:border-emerald-400 data-[state=active]:shadow-none rounded-none text-slate-400 text-xs px-3 h-9"
            >
              Overview
            </TabsTrigger>
            <TabsTrigger
              value="controls"
              className="data-[state=active]:bg-transparent data-[state=active]:text-emerald-400 data-[state=active]:border-b-2 data-[state=active]:border-emerald-400 data-[state=active]:shadow-none rounded-none text-slate-400 text-xs px-3 h-9"
            >
              Controls
            </TabsTrigger>
            <TabsTrigger
              value="commands"
              className="data-[state=active]:bg-transparent data-[state=active]:text-emerald-400 data-[state=active]:border-b-2 data-[state=active]:border-emerald-400 data-[state=active]:shadow-none rounded-none text-slate-400 text-xs px-3 h-9"
            >
              Commands
            </TabsTrigger>
            <TabsTrigger
              value="settings"
              className="data-[state=active]:bg-transparent data-[state=active]:text-emerald-400 data-[state=active]:border-b-2 data-[state=active]:border-emerald-400 data-[state=active]:shadow-none rounded-none text-slate-400 text-xs px-3 h-9"
            >
              Settings
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="flex-1 overflow-auto m-0">
            <ScrollArea className="h-full">
              <div className="p-4 space-y-5">
                {/* Live Metrics */}
                {metrics.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" /> Live Metrics
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {metrics.map((metric, i) => (
                        <div
                          key={i}
                          className="bg-slate-800/40 border border-slate-700/30 rounded-lg p-3"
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
                )}

                <Separator className="bg-slate-700/30" />

                {/* Capabilities */}
                {device.capabilities.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5" /> Capabilities
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {device.capabilities.map((cap, i) => (
                        <Badge
                          key={i}
                          variant="outline"
                          className="text-[10px] border-slate-600/50 bg-slate-800/30 text-slate-300"
                        >
                          {cap}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <Separator className="bg-slate-700/30" />

                {/* Device Info */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Settings className="w-3.5 h-3.5" /> Device Info
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Type</span>
                      <span className="text-slate-300">{config.label}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Protocol</span>
                      <span className="text-slate-300 font-mono">{device.protocol}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Connection</span>
                      <span className="text-slate-300">{device.connection}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Safety Critical</span>
                      <span className={device.safetyCritical ? 'text-amber-400' : 'text-slate-300'}>
                        {device.safetyCritical ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Last Seen</span>
                      <span className="text-slate-300">{new Date(device.lastSeen).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ID</span>
                      <span className="text-slate-300 font-mono text-[10px]">{device.id}</span>
                    </div>
                  </div>
                </div>

                <Separator className="bg-slate-700/30" />

                {/* Raw Metadata */}
                {Object.keys(device.metadata).length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                      Raw Metadata
                    </h4>
                    <pre className="text-[10px] text-slate-400 bg-slate-800/30 border border-slate-700/30 rounded-lg p-3 overflow-auto max-h-40 font-mono">
                      {JSON.stringify(device.metadata, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Controls Tab */}
          <TabsContent value="controls" className="flex-1 overflow-auto m-0">
            <ScrollArea className="h-full">
              <div className="p-4 space-y-3">
                {actions.length > 0 ? (
                  <>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5" /> Device Actions
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {actions.map(({ action, label, variant }) => (
                        <Button
                          key={action}
                          onClick={() => executeAction(action)}
                          disabled={!isConnected && action !== 'emergency_stop' || actionLoading === action}
                          variant={variant === 'default' ? 'default' : variant === 'destructive' ? 'destructive' : 'outline'}
                          className={`h-10 text-xs gap-1.5 ${
                            variant === 'default'
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : variant === 'destructive'
                                ? 'bg-red-600 hover:bg-red-500 text-white emergency-pulse'
                                : variant === 'secondary'
                                  ? 'border-slate-600/50 text-slate-300 hover:bg-slate-700/50'
                                  : 'border-slate-600/50 text-slate-300 hover:bg-slate-700/50'
                          }`}
                        >
                          {actionLoading === action ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : variant === 'destructive' ? (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          ) : null}
                          {label}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                    <Wrench className="w-8 h-8 mb-2 text-slate-600" />
                    <p className="text-sm">No actions available for this device type</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Commands Tab */}
          <TabsContent value="commands" className="flex-1 overflow-auto m-0">
            <ScrollArea className="h-full">
              <div className="p-4">
                {commands.length > 0 ? (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" /> Recent Commands
                    </h4>
                    {commands.map((cmd) => {
                      const cmdConfig = COMMAND_STATUS_CONFIG[cmd.status] || COMMAND_STATUS_CONFIG.pending
                      return (
                        <div
                          key={cmd.id}
                          className="bg-slate-800/30 border border-slate-700/30 rounded-lg p-3"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className={cmdConfig.color}>{cmdConfig.icon}</span>
                              <span className="text-sm font-medium text-white">{cmd.action}</span>
                            </div>
                            <span className="text-[10px] text-slate-500">
                              {new Date(cmd.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[10px]">
                            <Badge
                              variant="outline"
                              className={`text-[10px] px-1.5 py-0 h-4 ${
                                cmd.status === 'success'
                                  ? 'border-emerald-500/30 text-emerald-400'
                                  : cmd.status === 'failed'
                                    ? 'border-red-500/30 text-red-400'
                                    : 'border-amber-500/30 text-amber-400'
                              }`}
                            >
                              {cmd.status}
                            </Badge>
                            {cmd.latency !== undefined && (
                              <span className="text-slate-500">{cmd.latency}ms</span>
                            )}
                            {cmd.error && (
                              <span className="text-red-400 truncate">{cmd.error}</span>
                            )}
                          </div>
                          {cmd.result && (
                            <pre className="text-[10px] text-slate-400 mt-2 bg-slate-800/50 rounded p-2 font-mono overflow-auto max-h-20">
                              {cmd.result}
                            </pre>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                    <History className="w-8 h-8 mb-2 text-slate-600" />
                    <p className="text-sm">No command history</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="flex-1 overflow-auto m-0">
            <ScrollArea className="h-full">
              <div className="p-4 space-y-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Settings className="w-3.5 h-3.5" /> Configuration
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Device Name</span>
                      <span className="text-slate-300 font-medium">{device.name}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Device Type</span>
                      <span className="text-slate-300">{config.label}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Protocol</span>
                      <span className="text-slate-300 font-mono">{device.protocol}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Connection</span>
                      <span className="text-slate-300">{device.connection}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Safety Critical</span>
                      <Badge variant="outline" className={device.safetyCritical ? 'border-amber-500/30 text-amber-400 text-[10px]' : 'border-slate-600/50 text-slate-400 text-[10px]'}>
                        {device.safetyCritical ? 'Yes' : 'No'}
                      </Badge>
                    </div>
                  </div>
                </div>

                <Separator className="bg-slate-700/30" />

                <div>
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                    Protocol Details
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Protocol</span>
                      <span className="text-slate-300 font-mono">{device.protocol}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Transport</span>
                      <span className="text-slate-300">{device.connection}</span>
                    </div>
                    <div className="flex justify-between bg-slate-800/30 rounded-lg p-3">
                      <span className="text-slate-500">Last Seen</span>
                      <span className="text-slate-300">{new Date(device.lastSeen).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <Separator className="bg-slate-700/30" />

                {/* Device-specific metadata display */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                    Device Metadata
                  </h4>
                  <pre className="text-[10px] text-slate-400 bg-slate-800/30 border border-slate-700/30 rounded-lg p-3 overflow-auto max-h-60 font-mono">
                    {JSON.stringify(device.metadata, null, 2)}
                  </pre>
                </div>

                {/* Emergency Stop at bottom */}
                {device.safetyCritical && (
                  <>
                    <Separator className="bg-slate-700/30" />
                    <Button
                      onClick={() => executeAction('emergency_stop')}
                      variant="destructive"
                      className="w-full emergency-pulse font-bold gap-2"
                    >
                      <ShieldAlert className="w-4 h-4" />
                      EMERGENCY STOP
                    </Button>
                  </>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}
