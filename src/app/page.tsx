'use client'

import { useEffect, useState } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useHardwareStore } from '@/store/hardware-store'
import type { Device } from '@/store/hardware-store'
import { mapApiDevice, mapApiActivity } from '@/lib/api-mapper'
import { Header } from '@/components/hardware-brain/header'
import { DeviceGrid } from '@/components/hardware-brain/device-grid'
import { DeviceDetailPanel } from '@/components/hardware-brain/device-detail-panel'
import { ChatPanel } from '@/components/hardware-brain/chat-panel'
import { ActivityLog } from '@/components/hardware-brain/activity-log'
import { DiscoverModal } from '@/components/hardware-brain/discover-modal'

export default function Home() {
  const {
    setDevices,
    setActivities,
    setIsLoading,
    selectDevice,
    updateDevice,
    addActivity,
    devices,
  } = useHardwareStore()

  const [mobileTab, setMobileTab] = useState('devices')

  // Fetch devices on mount
  useEffect(() => {
    const fetchDevices = async () => {
      setIsLoading(true)
      try {
        const res = await fetch('/api/devices')
        if (res.ok) {
          const data = await res.json()
          if (data.success && Array.isArray(data.data)) {
            const mappedDevices = data.data.map((d: Record<string, unknown>) => mapApiDevice(d))
            setDevices(mappedDevices)
          }
        }
      } catch {
        // API not available yet, show empty state
      } finally {
        setIsLoading(false)
      }
    }

    const fetchActivities = async () => {
      try {
        const res = await fetch('/api/activities')
        if (res.ok) {
          const data = await res.json()
          if (data.success && Array.isArray(data.data)) {
            const mappedActivities = data.data.map((a: Record<string, unknown>) => mapApiActivity(a))
            setActivities(mappedActivities)
          }
        }
      } catch {
        // API not available yet
      }
    }

    fetchDevices()
    fetchActivities()
  }, [setDevices, setActivities, setIsLoading])

  const handleDeviceClick = (device: Device) => {
    selectDevice(device)
  }

  const handleDeviceAction = async (device: Device, action: string) => {
    if (action === 'connect') {
      // Update device status to connected
      updateDevice(device.id, { status: 'connected' })
      addActivity({
        id: crypto.randomUUID(),
        level: 'info',
        category: 'device',
        message: `Connecting to ${device.name}...`,
        timestamp: new Date().toISOString(),
        deviceId: device.id,
        deviceName: device.name,
      })

      try {
        const res = await fetch('/api/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: device.name,
            type: device.type,
            protocol: device.protocol,
            connection: device.connection.toLowerCase(),
            status: 'connected',
            capabilities: JSON.stringify(device.capabilities),
            safetyCritical: device.safetyCritical,
          }),
        })
        if (res.ok) {
          const data = await res.json()
          if (data.success && data.data) {
            const mappedDevice = mapApiDevice(data.data as Record<string, unknown>)
            updateDevice(device.id, mappedDevice)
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
        }
      } catch {
        addActivity({
          id: crypto.randomUUID(),
          level: 'warning',
          category: 'device',
          message: `Added ${device.name} locally`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
      }
      return
    }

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
        body: JSON.stringify({ action }),
      })

      if (res.ok) {
        const data = await res.json()
        // Refetch devices to get updated state
        try {
          const devicesRes = await fetch('/api/devices')
          if (devicesRes.ok) {
            const devicesData = await devicesRes.json()
            if (devicesData.success && Array.isArray(devicesData.data)) {
              const mappedDevices = devicesData.data.map((d: Record<string, unknown>) => mapApiDevice(d))
              setDevices(mappedDevices)
            }
          }
        } catch {
          // Ignore refetch error
        }
        addActivity({
          id: crypto.randomUUID(),
          level: 'info',
          category: 'device',
          message: data.data?.result?.message || `${action} executed on ${device.name}`,
          timestamp: new Date().toISOString(),
          deviceId: device.id,
          deviceName: device.name,
        })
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
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-dark grid-bg">
      {/* Header */}
      <Header />

      {/* Main Content */}
      <div className="flex-1 flex flex-col md:flex-row gap-0 md:gap-4 p-0 md:p-4 overflow-hidden">
        {/* Desktop Layout */}
        <div className="hidden md:flex md:flex-row md:flex-1 md:gap-4 md:overflow-hidden">
          {/* Device Dashboard - Left Side ~60% */}
          <div className="flex-1 lg:w-[60%] overflow-y-auto pr-1 no-scrollbar">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
                Device Dashboard
              </h2>
              <span className="text-xs text-slate-600">{devices.length} device{devices.length !== 1 ? 's' : ''}</span>
            </div>
            <DeviceGrid
              onDeviceClick={handleDeviceClick}
              onDeviceAction={handleDeviceAction}
            />
          </div>

          {/* AI Chat Panel - Right Side ~40% */}
          <div className="w-full lg:w-[40%] min-w-[320px] max-w-[520px]">
            <ChatPanel />
          </div>
        </div>

        {/* Mobile Layout with Tabs */}
        <div className="flex-1 md:hidden overflow-hidden flex flex-col">
          <div className="flex items-center px-3 py-2 border-b border-slate-700/30 bg-[#0a0f1e]/60">
            <Tabs value={mobileTab} onValueChange={setMobileTab} className="w-full">
              <TabsList className="bg-slate-800/50 border border-slate-700/30 w-full">
                <TabsTrigger
                  value="devices"
                  className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-emerald-400 text-slate-400 flex-1"
                >
                  Devices ({devices.length})
                </TabsTrigger>
                <TabsTrigger
                  value="chat"
                  className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-emerald-400 text-slate-400 flex-1"
                >
                  AI Chat
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="flex-1 overflow-hidden">
            {mobileTab === 'devices' ? (
              <div className="overflow-y-auto no-scrollbar h-full p-3">
                <DeviceGrid
                  onDeviceClick={handleDeviceClick}
                  onDeviceAction={handleDeviceAction}
                />
              </div>
            ) : (
              <div className="h-full">
                <ChatPanel />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Activity Log */}
      <ActivityLog />

      {/* Device Detail Panel */}
      <DeviceDetailPanel />

      {/* Discover Modal */}
      <DiscoverModal />
    </div>
  )
}
