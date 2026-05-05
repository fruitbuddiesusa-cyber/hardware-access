'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Info, AlertTriangle, XCircle, ShieldAlert, Activity,
  ChevronDown, ChevronUp,
} from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useHardwareStore } from '@/store/hardware-store'

const LEVEL_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string; border: string }> = {
  info: {
    icon: <Info className="w-3.5 h-3.5" />,
    color: 'text-sky-400',
    bg: 'bg-sky-500/8',
    border: 'border-sky-500/15',
  },
  warning: {
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
    color: 'text-amber-400',
    bg: 'bg-amber-500/8',
    border: 'border-amber-500/15',
  },
  error: {
    icon: <XCircle className="w-3.5 h-3.5" />,
    color: 'text-red-400',
    bg: 'bg-red-500/8',
    border: 'border-red-500/15',
  },
  critical: {
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
    color: 'text-red-400 critical-pulse',
    bg: 'bg-red-500/12',
    border: 'border-red-500/25',
  },
}

const CATEGORY_BADGE: Record<string, string> = {
  device: 'border-emerald-500/30 text-emerald-400 bg-emerald-500/8',
  workflow: 'border-amber-500/30 text-amber-400 bg-amber-500/8',
  system: 'border-sky-500/30 text-sky-400 bg-sky-500/8',
  safety: 'border-red-500/30 text-red-400 bg-red-500/8',
}

export function ActivityLog() {
  const { activities } = useHardwareStore()
  const [isOpen, setIsOpen] = useState(false)

  if (activities.length === 0) {
    return (
      <div className="border-t border-slate-700/40 bg-[#0a0f1e]/60 backdrop-blur-sm px-4 py-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Activity className="w-3.5 h-3.5" />
          <span>No recent activity</span>
        </div>
      </div>
    )
  }

  const criticalCount = activities.filter((a) => a.level === 'critical').length

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="border-t border-slate-700/40 bg-[#0a0f1e]/80 backdrop-blur-sm"
    >
      <CollapsibleTrigger asChild>
        <button className="flex items-center justify-between w-full px-4 py-2 hover:bg-slate-800/30 transition-colors">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-xs font-medium text-slate-400">Activity Log</span>
            <span className="text-[10px] text-slate-600">({activities.length})</span>
            {criticalCount > 0 && (
              <Badge variant="outline" className="border-red-500/30 text-red-400 bg-red-500/10 text-[10px] px-1.5 py-0 h-4 critical-pulse">
                {criticalCount} critical
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Show last activity as preview when collapsed */}
            {!isOpen && activities.length > 0 && (
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 max-w-xs truncate">
                {(() => {
                  const config = LEVEL_CONFIG[activities[0].level] || LEVEL_CONFIG.info
                  return <span className={config.color}>{config.icon}</span>
                })()}
                <span className="truncate">{activities[0].message}</span>
              </div>
            )}
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
            )}
          </div>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ScrollArea className="max-h-48">
          <div className="px-4 pb-3 space-y-1">
            <AnimatePresence initial={false}>
              {activities.slice(0, 30).map((activity) => {
                const config = LEVEL_CONFIG[activity.level] || LEVEL_CONFIG.info
                return (
                  <motion.div
                    key={activity.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.15 }}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border ${config.bg} ${config.border}`}
                  >
                    <span className={config.color}>{config.icon}</span>
                    <span className="text-xs text-slate-300 flex-1 truncate">
                      {activity.message}
                    </span>
                    {activity.category && (
                      <Badge
                        variant="outline"
                        className={`text-[9px] px-1.5 py-0 h-4 ${CATEGORY_BADGE[activity.category] || 'border-slate-600/50 text-slate-400'}`}
                      >
                        {activity.category}
                      </Badge>
                    )}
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
      </CollapsibleContent>
    </Collapsible>
  )
}
