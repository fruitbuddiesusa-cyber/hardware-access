'use client'

import { useEffect, useState } from 'react'
import { Database } from 'lucide-react'
import { Button } from '@/components/ui/button'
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

  const handleSeedDemo = async () => {
    addActivity({
      id: crypto.randomUUID(),
      type: 'pending',
      message: 'Seeding demo data...',
      timestamp: new Date().toISOString(),
      action: 'seed',
    })

    try {
      const res = await fetch('/api/seed', { method: 'POST' })
      if (res.ok) {
        const data = await res.json()
        if (data.success) {
          // Refetch devices from API after seeding
          const devicesRes = await fetch('/api/devices')
          if (devicesRes.ok) {
            const devicesData = await devicesRes.json()
            if (devicesData.success && Array.isArray(devicesData.data)) {
              const mappedDevices = devicesData.data.map((d: Record<string, unknown>) => mapApiDevice(d))
              setDevices(mappedDevices)
            }
          }
          // Refetch activities
          const activitiesRes = await fetch('/api/activities')
          if (activitiesRes.ok) {
            const activitiesData = await activitiesRes.json()
            if (activitiesData.success && Array.isArray(activitiesData.data)) {
              const mappedActivities = activitiesData.data.map((a: Record<string, unknown>) => mapApiActivity(a))
              setActivities(mappedActivities)
            }
          }
          addActivity({
            id: crypto.randomUUID(),
            type: 'success',
            message: data.data?.message || 'Demo data seeded successfully',
            timestamp: new Date().toISOString(),
            action: 'seed',
          })
        } else {
          seedLocalDemo()
        }
      } else {
        seedLocalDemo()
      }
    } catch {
      seedLocalDemo()
    }
  }

  const seedLocalDemo = () => {
    const demoDevices: Device[] = [
      {
        id: 'demo-cam-1',
        name: 'Canon EOS R5',
        brand: 'Canon',
        type: 'camera',
        status: 'connected',
        connectionType: 'USB',
        metrics: [
          { label: 'ISO', value: 400 },
          { label: 'Shutter', value: '1/125' },
          { label: 'Aperture', value: 'f/5.6' },
          { label: 'Battery', value: 85, unit: '%' },
        ],
        lastSeen: new Date().toISOString(),
        firmware: '1.5.2',
        serialNumber: 'CN-R5-2024001',
        iso: '400',
        shutterSpeed: '1/125',
        aperture: 'f/5.6',
        capturing: false,
        color: '#e11d48',
      },
      {
        id: 'demo-printer-1',
        name: 'Ender 3 Pro',
        brand: 'Creality',
        type: 'printer3d',
        status: 'busy',
        connectionType: 'USB',
        metrics: [
          { label: 'Hotend', value: 210, unit: '°C' },
          { label: 'Bed', value: 60, unit: '°C' },
          { label: 'Progress', value: 47, unit: '%' },
          { label: 'Layer', value: 128, unit: '/272' },
        ],
        lastSeen: new Date().toISOString(),
        firmware: 'Marlin 2.1.2',
        hotendTemp: 210,
        bedTemp: 60,
        targetHotendTemp: 210,
        targetBedTemp: 60,
        printProgress: 47,
        printing: true,
        paused: false,
        posX: 124.5,
        posY: 98.3,
        posZ: 64.2,
        color: '#10b981',
      },
      {
        id: 'demo-drone-1',
        name: 'DJI Mini 4 Pro',
        brand: 'DJI',
        type: 'drone',
        status: 'connected',
        connectionType: 'WiFi',
        metrics: [
          { label: 'Battery', value: 92, unit: '%' },
          { label: 'Altitude', value: 0, unit: 'm' },
          { label: 'Speed', value: 0, unit: 'm/s' },
          { label: 'GPS', value: 'Locked' },
        ],
        lastSeen: new Date().toISOString(),
        firmware: '3.2.1',
        battery: 92,
        altitude: 0,
        flying: false,
        gpsLat: 37.7749,
        gpsLng: -122.4194,
        speed: 0,
        heading: 0,
        color: '#06b6d4',
      },
      {
        id: 'demo-webcam-1',
        name: 'Logitech C920',
        brand: 'Logitech',
        type: 'webcam',
        status: 'connected',
        connectionType: 'USB',
        metrics: [
          { label: 'Resolution', value: '1920x1080' },
          { label: 'FPS', value: 30 },
          { label: 'Focus', value: 'Auto' },
        ],
        lastSeen: new Date().toISOString(),
        firmware: '2.1.0',
        color: '#14b8a6',
      },
      {
        id: 'demo-generic-1',
        name: 'Arduino Uno R4',
        brand: 'Arduino',
        type: 'generic',
        status: 'connected',
        connectionType: 'USB',
        metrics: [
          { label: 'Pins', value: 14 },
          { label: 'Sketch', value: 'sensor_read.ino' },
          { label: 'WiFi', value: 'Yes' },
        ],
        lastSeen: new Date().toISOString(),
        firmware: '1.8.4',
        ipAddress: '192.168.1.55',
        powerOn: true,
        capabilities: ['digital_write', 'analog_write', 'analog_read', 'upload_code'],
        color: '#0ea5e9',
        _apiType: 'microcontroller',
      },
      {
        id: 'demo-sensor-1',
        name: 'DHT22 Sensor',
        brand: 'AOSONG',
        type: 'generic',
        status: 'connected',
        connectionType: 'BT',
        metrics: [
          { label: 'Temp', value: '23.4°C' },
          { label: 'Humidity', value: '45.2%' },
          { label: 'Type', value: 'Temp+Humidity' },
        ],
        lastSeen: new Date().toISOString(),
        powerOn: true,
        color: '#f59e0b',
        _apiType: 'sensor',
      },
    ]

    setDevices(demoDevices)
    addActivity({
      id: crypto.randomUUID(),
      type: 'success',
      message: `Loaded ${demoDevices.length} demo devices (local)`,
      timestamp: new Date().toISOString(),
      action: 'seed',
    })
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-dark grid-bg">
      {/* Header */}
      <Header />

      {/* Main Content */}
      <div className="flex-1 flex flex-col md:flex-row gap-4 p-4 overflow-hidden">
        {/* Desktop Layout */}
        <div className="hidden md:flex md:flex-row md:flex-1 md:gap-4 md:overflow-hidden">
          {/* Device Dashboard - Left Side ~60% */}
          <div className="flex-1 lg:w-[60%] overflow-y-auto pr-1 no-scrollbar">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
                Device Dashboard
              </h2>
              <Button
                onClick={handleSeedDemo}
                variant="ghost"
                size="sm"
                className="text-xs text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 gap-1.5"
              >
                <Database className="w-3.5 h-3.5" />
                Seed Demo Data
              </Button>
            </div>
            <DeviceGrid
              onDeviceClick={handleDeviceClick}
              onDeviceAction={handleDeviceAction}
            />
          </div>

          {/* AI Chat Panel - Right Side ~40% */}
          <div className="w-full lg:w-[40%] min-w-[320px] max-w-[500px]">
            <ChatPanel />
          </div>
        </div>

        {/* Mobile Layout with Tabs */}
        <div className="flex-1 md:hidden overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <Tabs value={mobileTab} onValueChange={setMobileTab}>
              <TabsList className="bg-slate-800/50 border border-slate-700/30">
                <TabsTrigger
                  value="devices"
                  className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-emerald-400 text-slate-400"
                >
                  Devices ({devices.length})
                </TabsTrigger>
                <TabsTrigger
                  value="chat"
                  className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-emerald-400 text-slate-400"
                >
                  AI Chat
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Button
              onClick={handleSeedDemo}
              variant="ghost"
              size="sm"
              className="text-xs text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 gap-1.5"
            >
              <Database className="w-3.5 h-3.5" />
              Demo
            </Button>
          </div>

          {mobileTab === 'devices' ? (
            <div className="overflow-y-auto no-scrollbar" style={{ maxHeight: 'calc(100vh - 14rem)' }}>
              <DeviceGrid
                onDeviceClick={handleDeviceClick}
                onDeviceAction={handleDeviceAction}
              />
            </div>
          ) : (
            <div className="overflow-hidden" style={{ height: 'calc(100vh - 14rem)' }}>
              <ChatPanel />
            </div>
          )}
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
