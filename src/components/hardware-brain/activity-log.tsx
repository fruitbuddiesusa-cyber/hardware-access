'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Clock, XCircle, Info, Activity } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useHardwareStore } from '@/store/hardware-store'

const typeConfig: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  success: {
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
  },
  pending: {
    icon: <Clock className="w-3.5 h-3.5" />,
    color: 'text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
  },
  failed: {
    icon: <XCircle className="w-3.5 h-3.5" />,
    color: 'text-red-400',
    bg: 'bg-red-500/10 border-red-500/20',
  },
  info: {
    icon: <Info className="w-3.5 h-3.5" />,
    color: 'text-sky-400',
    bg: 'bg-sky-500/10 border-sky-500/20',
  },
}

export function ActivityLog() {
  const { activities } = useHardwareStore()

  if (activities.length === 0) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 text-xs text-slate-600">
        <Activity className="w-4 h-4" />
        <span>No recent activity</span>
      </div>
    )
  }

  return (
    <div className="border-t border-slate-700/50 bg-slate-900/60 backdrop-blur-sm">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-700/30">
        <Activity className="w-3.5 h-3.5 text-slate-500" />
        <span className="text-xs font-medium text-slate-400">Activity Log</span>
        <span className="text-[10px] text-slate-600">({activities.length})</span>
      </div>
      <ScrollArea className="h-24">
        <div className="px-4 py-2 space-y-1.5">
          <AnimatePresence initial={false}>
            {activities.map((activity) => {
              const config = typeConfig[activity.type] || typeConfig.info
              return (
                <motion.div
                  key={activity.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.15 }}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border ${config.bg}`}
                >
                  <span className={config.color}>{config.icon}</span>
                  <span className="text-xs text-slate-300 flex-1 truncate">
                    {activity.message}
                  </span>
                  {activity.deviceName && (
                    <span className="text-[10px] text-slate-500 flex-shrink-0">
                      [{activity.deviceName}]
                    </span>
                  )}
                  <span className="text-[10px] text-slate-600 flex-shrink-0">
                    {new Date(activity.timestamp).toLocaleTimeString()}
                  </span>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  )
}
