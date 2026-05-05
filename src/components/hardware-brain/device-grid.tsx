'use client'

import { Cpu, Radar } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { DeviceCard } from './device-card'
import { useHardwareStore } from '@/store/hardware-store'
import type { Device } from '@/store/hardware-store'

interface DeviceGridProps {
  onDeviceClick: (device: Device) => void
  onDeviceAction: (device: Device, action: string) => void
}

export function DeviceGrid({ onDeviceClick, onDeviceAction }: DeviceGridProps) {
  const { devices, isLoading } = useHardwareStore()

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-700/40 bg-[#0f172a]/80 p-4">
            <div className="flex items-start gap-3 mb-3">
              <Skeleton className="w-11 h-11 rounded-lg bg-slate-700/30" />
              <div className="flex-1">
                <Skeleton className="h-4 w-24 bg-slate-700/30 mb-1" />
                <Skeleton className="h-3 w-16 bg-slate-700/30" />
              </div>
              <Skeleton className="w-8 h-4 rounded bg-slate-700/30" />
            </div>
            <div className="flex gap-2 mb-3">
              <Skeleton className="h-5 w-12 bg-slate-700/30 rounded" />
              <Skeleton className="h-5 w-14 bg-slate-700/30 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              <Skeleton className="h-7 bg-slate-700/30 rounded-md" />
              <Skeleton className="h-7 bg-slate-700/30 rounded-md" />
              <Skeleton className="h-7 bg-slate-700/30 rounded-md" />
              <Skeleton className="h-7 bg-slate-700/30 rounded-md" />
            </div>
            <div className="flex gap-1.5">
              <Skeleton className="h-7 w-14 bg-slate-700/30 rounded" />
              <Skeleton className="h-7 w-12 bg-slate-700/30 rounded" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (devices.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4">
        <div className="flex items-center justify-center w-20 h-20 rounded-2xl bg-slate-800/30 border border-slate-700/40 mb-4">
          <Cpu className="w-10 h-10 text-slate-600" />
        </div>
        <h3 className="text-lg font-semibold text-slate-400 mb-1">No Devices Connected</h3>
        <p className="text-sm text-slate-600 text-center mb-4">
          Scan your network to discover and connect hardware devices
        </p>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Radar className="w-4 h-4" />
          <span>Click &quot;Discover&quot; to scan for devices</span>
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
      {devices.map((device) => (
        <DeviceCard
          key={device.id}
          device={device}
          onClick={() => onDeviceClick(device)}
          onAction={(action) => onDeviceAction(device, action)}
        />
      ))}
    </div>
  )
}
