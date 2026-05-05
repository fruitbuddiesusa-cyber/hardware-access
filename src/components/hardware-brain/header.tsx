'use client'

import { Zap, Radar, Database, ShieldAlert, Wifi, Usb, Bluetooth, EthernetPort } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useHardwareStore } from '@/store/hardware-store'
import { mapApiDevice } from '@/lib/api-mapper'

export function Header() {
  const { devices, isDiscovering, setIsDiscovering, setDiscoverResults, setShowDiscoverModal, addActivity } = useHardwareStore()

  const connectedCount = devices.filter((d) => d.status === 'connected' || d.status === 'busy').length
  const safetyCount = devices.filter((d) => d.safetyCritical && (d.status === 'connected' || d.status === 'busy')).length

  const connectionCounts = devices.reduce<Record<string, number>>((acc, d) => {
    const conn = d.connection || 'Unknown'
    acc[conn] = (acc[conn] || 0) + 1
    return acc
  }, {})

  const handleDiscover = async () => {
    setIsDiscovering(true)
    addActivity({
      id: crypto.randomUUID(),
      level: 'info',
      category: 'system',
      message: 'Scanning for devices...',
      timestamp: new Date().toISOString(),
    })

    try {
      const res = await fetch('/api/devices/discover', { method: 'POST' })
      if (res.ok) {
        const json = await res.json()
        const discovered = json.data?.discovered || json.data?.devices || []
        const mappedDevices = discovered.map((d: Record<string, unknown>) =>
          mapApiDevice({ ...d, status: d.status || 'disconnected' })
        )
        setDiscoverResults(mappedDevices)
        setShowDiscoverModal(true)
        addActivity({
          id: crypto.randomUUID(),
          level: 'info',
          category: 'system',
          message: `Scan complete: ${json.data?.created || 0} new, ${json.data?.updated || 0} updated`,
          timestamp: new Date().toISOString(),
        })
      } else {
        addActivity({
          id: crypto.randomUUID(),
          level: 'error',
          category: 'system',
          message: 'Scan failed — API unavailable',
          timestamp: new Date().toISOString(),
        })
      }
    } catch {
      addActivity({
        id: crypto.randomUUID(),
        level: 'error',
        category: 'system',
        message: 'Scan failed — Network error',
        timestamp: new Date().toISOString(),
      })
    } finally {
      setIsDiscovering(false)
    }
  }

  const handleEmergencyStop = async () => {
    addActivity({
      id: crypto.randomUUID(),
      level: 'critical',
      category: 'safety',
      message: 'EMERGENCY STOP — All devices halted',
      timestamp: new Date().toISOString(),
    })

    // Send emergency stop to all connected safety-critical devices
    const criticalDevices = devices.filter((d) => d.safetyCritical && d.status !== 'disconnected')
    for (const device of criticalDevices) {
      try {
        await fetch(`/api/devices/${device.id}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'emergency_stop' }),
        })
      } catch {
        // Continue stopping other devices even if one fails
      }
    }
  }

  const handleSeedDemo = async () => {
    addActivity({
      id: crypto.randomUUID(),
      level: 'info',
      category: 'system',
      message: 'Seeding demo data...',
      timestamp: new Date().toISOString(),
    })

    try {
      const res = await fetch('/api/seed', { method: 'POST' })
      if (res.ok) {
        const data = await res.json()
        if (data.success) {
          addActivity({
            id: crypto.randomUUID(),
            level: 'info',
            category: 'system',
            message: data.data?.message || 'Demo data seeded successfully',
            timestamp: new Date().toISOString(),
          })
          // Trigger a refetch by reloading devices
          try {
            const devicesRes = await fetch('/api/devices')
            if (devicesRes.ok) {
              const devicesData = await devicesRes.json()
              if (devicesData.success && Array.isArray(devicesData.data)) {
                const { setDevices } = useHardwareStore.getState()
                setDevices(devicesData.data.map((d: Record<string, unknown>) => mapApiDevice(d)))
              }
            }
          } catch {
            // Ignore refetch error
          }
        }
      } else {
        addActivity({
          id: crypto.randomUUID(),
          level: 'warning',
          category: 'system',
          message: 'Failed to seed demo data',
          timestamp: new Date().toISOString(),
        })
      }
    } catch {
      addActivity({
        id: crypto.randomUUID(),
        level: 'warning',
        category: 'system',
        message: 'Seed API unavailable',
        timestamp: new Date().toISOString(),
      })
    }
  }

  const connectionIconMap: Record<string, React.ReactNode> = {
    USB: <Usb className="w-3.5 h-3.5" />,
    WiFi: <Wifi className="w-3.5 h-3.5" />,
    BT: <Bluetooth className="w-3.5 h-3.5" />,
    Ethernet: <EthernetPort className="w-3.5 h-3.5" />,
  }

  return (
    <header className="flex items-center justify-between px-4 md:px-6 py-3 border-b border-slate-700/50 bg-[#0a0f1e]/90 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/25">
            <Zap className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">
            AI Hardware Orchestrator
          </h1>
          <p className="text-[11px] text-slate-500 hidden sm:block">
            Real-time AI-powered hardware control
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 md:gap-3">
        {/* Connection type counts */}
        <div className="hidden md:flex items-center gap-2">
          {Object.entries(connectionCounts).map(([conn, count]) => (
            <div key={conn} className="flex items-center gap-1 text-slate-400 text-xs">
              {connectionIconMap[conn] || <Wifi className="w-3.5 h-3.5" />}
              <span>{count}</span>
            </div>
          ))}
        </div>

        {/* Connected devices badge */}
        <Badge
          variant="outline"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 gap-1.5 text-xs"
        >
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {connectedCount} connected
        </Badge>

        {/* Safety critical indicator */}
        {safetyCount > 0 && (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/10 text-amber-400 gap-1.5 text-xs"
          >
            <ShieldAlert className="w-3 h-3" />
            {safetyCount} critical
          </Badge>
        )}

        {/* Discover Devices */}
        <Button
          onClick={handleDiscover}
          disabled={isDiscovering}
          variant="outline"
          size="sm"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300 gap-2 text-xs"
        >
          <Radar className={`w-4 h-4 ${isDiscovering ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isDiscovering ? 'Scanning...' : 'Discover'}</span>
        </Button>

        {/* Seed Demo Data */}
        <Button
          onClick={handleSeedDemo}
          variant="ghost"
          size="sm"
          className="text-xs text-slate-500 hover:text-amber-400 hover:bg-amber-500/10 gap-1.5"
        >
          <Database className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Seed Demo</span>
        </Button>

        {/* Emergency Stop */}
        <Button
          onClick={handleEmergencyStop}
          variant="destructive"
          size="sm"
          className="emergency-pulse gap-2 text-xs font-bold"
        >
          <ShieldAlert className="w-4 h-4" />
          <span className="hidden sm:inline">E-STOP</span>
        </Button>
      </div>
    </header>
  )
}
