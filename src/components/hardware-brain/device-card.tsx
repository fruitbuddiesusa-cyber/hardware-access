'use client'

import { motion } from 'framer-motion'
import {
  Camera,
  Printer,
  Joystick,
  Monitor,
  Cpu,
  Usb,
  Wifi,
  Bluetooth,
  Battery,
  Thermometer,
  MapPin,
  ThermometerSun,
  FileText,
  Grab,
  CircuitBoard,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { Device, DeviceType, ConnectionType } from '@/store/hardware-store'

const deviceIconMap: Record<DeviceType, React.ReactNode> = {
  camera: <Camera className="w-6 h-6" />,
  printer3d: <Printer className="w-6 h-6" />,
  drone: <Joystick className="w-6 h-6" />,
  webcam: <Monitor className="w-6 h-6" />,
  generic: <Cpu className="w-6 h-6" />,
}

// Additional icons for API-specific types
const apiTypeIconMap: Record<string, React.ReactNode> = {
  microcontroller: <CircuitBoard className="w-6 h-6" />,
  sensor: <ThermometerSun className="w-6 h-6" />,
  robot_arm: <Grab className="w-6 h-6" />,
  printer: <FileText className="w-6 h-6" />,
}

const connectionIconMap: Record<ConnectionType, React.ReactNode> = {
  USB: <Usb className="w-3 h-3" />,
  WiFi: <Wifi className="w-3 h-3" />,
  BT: <Bluetooth className="w-3 h-3" />,
}

const statusColors: Record<string, string> = {
  connected: 'bg-emerald-400',
  busy: 'bg-amber-400',
  disconnected: 'bg-red-400',
  error: 'bg-red-500',
}

const statusGlow: Record<string, string> = {
  connected: 'shadow-[0_0_15px_rgba(16,185,129,0.3)]',
  busy: 'shadow-[0_0_15px_rgba(245,158,11,0.3)]',
  disconnected: '',
  error: 'shadow-[0_0_15px_rgba(239,68,68,0.3)]',
}

const statusLabel: Record<string, string> = {
  connected: 'Online',
  busy: 'Busy',
  disconnected: 'Offline',
  error: 'Error',
}

function getMetricIcon(label: string) {
  const lower = label.toLowerCase()
  if (lower.includes('batt') || lower.includes('power')) return <Battery className="w-3.5 h-3.5" />
  if (lower.includes('temp') || lower.includes('hotend') || lower.includes('bed')) return <Thermometer className="w-3.5 h-3.5" />
  if (lower.includes('gps') || lower.includes('lat') || lower.includes('lng')) return <MapPin className="w-3.5 h-3.5" />
  return null
}

function getDeviceIcon(device: Device): React.ReactNode {
  if (device._apiType && apiTypeIconMap[device._apiType]) {
    return apiTypeIconMap[device._apiType]
  }
  return deviceIconMap[device.type]
}

interface DeviceCardProps {
  device: Device
  onClick: () => void
  onAction: (action: string) => void
}

export function DeviceCard({ device, onClick, onAction }: DeviceCardProps) {
  const isConnected = device.status === 'connected' || device.status === 'busy'
  const deviceColor = device.color || '#10B981'

  return (
    <motion.div
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
    >
      <Card
        onClick={onClick}
        className={`relative overflow-hidden bg-slate-900/80 border border-slate-700/50 backdrop-blur cursor-pointer transition-all duration-300 hover:border-emerald-500/30 ${isConnected ? statusGlow[device.status] : ''}`}
      >
        {/* Animated glow bar at top for connected devices */}
        {isConnected && (
          <div
            className="absolute top-0 left-0 right-0 h-0.5 animate-pulse"
            style={{ background: `linear-gradient(90deg, transparent, ${deviceColor}, transparent)` }}
          />
        )}

        <div className="p-4">
          {/* Header: Icon + Name + Status */}
          <div className="flex items-start justify-between mb-3">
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
              <div>
                <h3 className="text-sm font-semibold text-white leading-tight">
                  {device.name}
                </h3>
                <p className="text-xs text-slate-500">{device.brand}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full ${statusColors[device.status]} ${isConnected ? 'animate-pulse' : ''}`} />
              <span className="text-xs text-slate-400">{statusLabel[device.status]}</span>
            </div>
          </div>

          {/* Connection Type Badge */}
          <div className="flex items-center gap-2 mb-3">
            <Badge
              variant="outline"
              className="border-slate-600/50 bg-slate-800/50 text-slate-400 text-[10px] gap-1 px-1.5 py-0"
            >
              {connectionIconMap[device.connectionType]}
              {device.connectionType}
            </Badge>
            {device._apiType && (
              <Badge
                variant="outline"
                className="border-slate-600/50 bg-slate-800/50 text-slate-400 text-[10px] px-1.5 py-0"
              >
                {device._apiType.replace('_', ' ')}
              </Badge>
            )}
            <span className="text-[10px] text-slate-600">
              {new Date(device.lastSeen).toLocaleTimeString()}
            </span>
          </div>

          {/* Key Metrics */}
          {device.metrics.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {device.metrics.slice(0, 4).map((metric, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 bg-slate-800/50 rounded px-2 py-1"
                >
                  {getMetricIcon(metric.label) && (
                    <span className="text-slate-500">{getMetricIcon(metric.label)}</span>
                  )}
                  <span className="text-[10px] text-slate-500 truncate">
                    {metric.label}:
                  </span>
                  <span className="text-[10px] text-white font-medium">
                    {metric.value}{metric.unit || ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5">
            {device.type === 'camera' && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('capture_photo') }}
                  disabled={!isConnected}
                >
                  <Camera className="w-3 h-3" /> Capture
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('capture_video') }}
                  disabled={!isConnected}
                >
                  🎬 Video
                </Button>
              </>
            )}
            {device.type === 'printer3d' && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('start_print') }}
                  disabled={!isConnected}
                >
                  <Printer className="w-3 h-3" /> Print
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('pause') }}
                  disabled={!isConnected}
                >
                  ⏸ Pause
                </Button>
              </>
            )}
            {device.type === 'drone' && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('takeoff') }}
                  disabled={!isConnected}
                >
                  🚁 Fly
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1 text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('capture') }}
                  disabled={!isConnected}
                >
                  <Camera className="w-3 h-3" /> Capture
                </Button>
              </>
            )}
            {device.type === 'webcam' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('capture_photo') }}
                disabled={!isConnected}
              >
                <Camera className="w-3 h-3" /> Snapshot
              </Button>
            )}
            {device.type === 'generic' && device._apiType === 'sensor' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('read') }}
                disabled={!isConnected}
              >
                <Thermometer className="w-3 h-3" /> Read
              </Button>
            )}
            {device.type === 'generic' && device._apiType === 'microcontroller' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('status') }}
                disabled={!isConnected}
              >
                <CircuitBoard className="w-3 h-3" /> Status
              </Button>
            )}
            {device.type === 'generic' && device._apiType === 'robot_arm' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('home') }}
                disabled={!isConnected}
              >
                <Grab className="w-3 h-3" /> Home
              </Button>
            )}
            {device.type === 'generic' && device._apiType === 'printer' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('status') }}
                disabled={!isConnected}
              >
                <FileText className="w-3 h-3" /> Status
              </Button>
            )}
            {device.type === 'generic' && !device._apiType && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2"
                onClick={(e) => {
                  e.stopPropagation()
                  onAction(device.powerOn ? 'off' : 'on')
                }}
                disabled={device.status === 'disconnected'}
              >
                ⚡ {device.powerOn ? 'Off' : 'On'}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  )
}
