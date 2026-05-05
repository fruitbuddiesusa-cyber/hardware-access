'use client'

import { motion } from 'framer-motion'
import {
  Bot,
  Plane,
  Printer,
  Camera,
  Smartphone,
  Home,
  Grab,
  Cog,
  Zap,
  Truck,
  Thermometer,
  Usb,
  Wifi,
  Bluetooth,
  EthernetPort,
  ShieldAlert,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { Device } from '@/store/hardware-store'
import { DEVICE_CONFIG, STATUS_CONFIG } from '@/store/hardware-store'
import { getDeviceMetrics } from '@/lib/api-mapper'

// ─── Icon Map ─────────────────────────────────────────────────────
const ICON_COMPONENTS: Record<string, React.ComponentType<{ className?: string }>> = {
  Bot,
  Plane,
  Printer,
  Camera,
  Smartphone,
  Home,
  Grab,
  Cog,
  Zap,
  Truck,
  Thermometer,
}

function getDeviceIcon(type: string) {
  const config = DEVICE_CONFIG[type]
  const iconName = config?.icon || 'Zap'
  const IconComp = ICON_COMPONENTS[iconName] || Zap
  return <IconComp className="w-6 h-6" />
}

const CONNECTION_ICON_MAP: Record<string, React.ReactNode> = {
  USB: <Usb className="w-3 h-3" />,
  WiFi: <Wifi className="w-3 h-3" />,
  BT: <Bluetooth className="w-3 h-3" />,
  Ethernet: <EthernetPort className="w-3 h-3" />,
}

interface DeviceCardProps {
  device: Device
  onClick: () => void
  onAction: (action: string) => void
}

export function DeviceCard({ device, onClick, onAction }: DeviceCardProps) {
  const config = DEVICE_CONFIG[device.type] || { icon: 'Zap', color: '#64748b', label: device.type }
  const statusConfig = STATUS_CONFIG[device.status] || STATUS_CONFIG.disconnected
  const isConnected = device.status === 'connected' || device.status === 'busy'
  const deviceColor = config.color
  const metrics = getDeviceMetrics(device)

  return (
    <motion.div
      whileHover={{ scale: 1.015, y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
    >
      <Card
        onClick={onClick}
        className={`relative overflow-hidden bg-[#0f172a]/80 border border-slate-700/40 backdrop-blur cursor-pointer transition-all duration-300 hover:border-emerald-500/30 group ${isConnected ? statusConfig.glowClass : ''}`}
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
                className="flex items-center justify-center w-11 h-11 rounded-lg"
                style={{
                  backgroundColor: isConnected ? `${deviceColor}22` : 'rgba(51,65,85,0.3)',
                  color: isConnected ? deviceColor : '#475569',
                }}
              >
                {getDeviceIcon(device.type)}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white leading-tight">
                  {device.name}
                </h3>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Badge
                    variant="outline"
                    className="text-[10px] border-current/30 px-1.5 py-0 h-4"
                    style={{ color: deviceColor, borderColor: `${deviceColor}40`, backgroundColor: `${deviceColor}15` }}
                  >
                    {config.label}
                  </Badge>
                  {device.safetyCritical && (
                    <ShieldAlert className="w-3 h-3 text-amber-400" />
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full ${statusConfig.dotClass} ${isConnected ? 'animate-pulse' : ''}`} />
              <span className="text-[10px] text-slate-400">{statusConfig.label}</span>
            </div>
          </div>

          {/* Connection Type Badge */}
          <div className="flex items-center gap-2 mb-3">
            <Badge
              variant="outline"
              className="border-slate-700/50 bg-slate-800/40 text-slate-400 text-[10px] gap-1 px-1.5 py-0 h-5"
            >
              {CONNECTION_ICON_MAP[device.connection] || <Wifi className="w-3 h-3" />}
              {device.connection}
            </Badge>
            <Badge
              variant="outline"
              className="border-slate-700/50 bg-slate-800/40 text-slate-400 text-[10px] px-1.5 py-0 h-5"
            >
              {device.protocol}
            </Badge>
            <span className="text-[10px] text-slate-600 ml-auto">
              {new Date(device.lastSeen).toLocaleTimeString()}
            </span>
          </div>

          {/* Key Metrics */}
          {metrics.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {metrics.map((metric, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 bg-slate-800/40 rounded-md px-2 py-1.5"
                >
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

          {/* Quick Action Buttons (visible on hover or always for connected) */}
          <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity">
            {isConnected && (
              <>
                {device.safetyCritical && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[10px] gap-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 px-2"
                    onClick={(e) => { e.stopPropagation(); onAction('emergency_stop') }}
                  >
                    <ShieldAlert className="w-3 h-3" /> E-Stop
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[10px] gap-1 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 px-2"
                  onClick={(e) => { e.stopPropagation(); onAction('status') }}
                >
                  Status
                </Button>
              </>
            )}
            {!isConnected && device.status === 'disconnected' && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[10px] gap-1 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 px-2"
                onClick={(e) => { e.stopPropagation(); onAction('connect') }}
              >
                Connect
              </Button>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  )
}
