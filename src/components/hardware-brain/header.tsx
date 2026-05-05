'use client'

import { Brain, Radar, Wifi, Usb, Bluetooth, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useHardwareStore } from '@/store/hardware-store'
import { mapApiDevice } from '@/lib/api-mapper'

export function Header() {
  const { devices, isScanning, setIsScanning, setDiscoverResults, setShowDiscoverModal, addActivity } = useHardwareStore()

  const connectedCount = devices.filter((d) => d.status === 'connected' || d.status === 'busy').length
  const usbCount = devices.filter((d) => d.connectionType === 'USB').length
  const wifiCount = devices.filter((d) => d.connectionType === 'WiFi').length
  const btCount = devices.filter((d) => d.connectionType === 'BT').length

  const handleScan = async () => {
    setIsScanning(true)
    addActivity({
      id: crypto.randomUUID(),
      type: 'pending',
      message: 'Scanning for devices...',
      timestamp: new Date().toISOString(),
      action: 'scan',
    })

    try {
      const res = await fetch('/api/discover')
      if (res.ok) {
        const json = await res.json()
        const discovered = json.data?.devices || json.devices || []
        const mappedDevices = discovered.map((d: Record<string, unknown>) => mapApiDevice({ ...d, status: 'disconnected' }))
        setDiscoverResults(mappedDevices)
        setShowDiscoverModal(true)
        addActivity({
          id: crypto.randomUUID(),
          type: 'success',
          message: `Found ${discovered.length} device(s) in ${json.data?.scanDuration || '?'}`,
          timestamp: new Date().toISOString(),
          action: 'scan',
        })
      } else {
        addActivity({
          id: crypto.randomUUID(),
          type: 'failed',
          message: 'Scan failed - API unavailable',
          timestamp: new Date().toISOString(),
          action: 'scan',
        })
      }
    } catch {
      addActivity({
        id: crypto.randomUUID(),
        type: 'failed',
        message: 'Scan failed - Network error',
        timestamp: new Date().toISOString(),
        action: 'scan',
      })
    } finally {
      setIsScanning(false)
    }
  }

  return (
    <header className="flex items-center justify-between px-4 md:px-6 py-3 border-b border-slate-700/50 bg-slate-900/80 backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-500/20 border border-emerald-500/30">
            <Brain className="w-6 h-6 text-emerald-400" />
          </div>
          <div className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">
            AI Hardware Brain
          </h1>
          <p className="text-xs text-slate-500 hidden sm:block">
            Real-time Hardware Control Interface
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 md:gap-4">
        {/* Connection Stats */}
        <div className="hidden md:flex items-center gap-2">
          {usbCount > 0 && (
            <div className="flex items-center gap-1 text-slate-400 text-xs">
              <Usb className="w-3.5 h-3.5" />
              <span>{usbCount}</span>
            </div>
          )}
          {wifiCount > 0 && (
            <div className="flex items-center gap-1 text-slate-400 text-xs">
              <Wifi className="w-3.5 h-3.5" />
              <span>{wifiCount}</span>
            </div>
          )}
          {btCount > 0 && (
            <div className="flex items-center gap-1 text-slate-400 text-xs">
              <Bluetooth className="w-3.5 h-3.5" />
              <span>{btCount}</span>
            </div>
          )}
        </div>

        <Badge
          variant="outline"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 gap-1.5"
        >
          <Zap className="w-3 h-3" />
          {connectedCount} connected
        </Badge>

        <Button
          onClick={handleScan}
          disabled={isScanning}
          variant="outline"
          size="sm"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300 gap-2"
        >
          <Radar className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isScanning ? 'Scanning...' : 'Scan Devices'}</span>
        </Button>
      </div>
    </header>
  )
}
