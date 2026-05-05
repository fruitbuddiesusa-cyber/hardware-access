'use client'

import { create } from 'zustand'

// ─── Device Type Config ───────────────────────────────────────────
export const DEVICE_CONFIG: Record<string, { icon: string; color: string; label: string }> = {
  humanoid: { icon: 'Bot', color: '#8b5cf6', label: 'Humanoid' },
  drone: { icon: 'Plane', color: '#06b6d4', label: 'Drone' },
  printer_3d: { icon: 'Printer', color: '#10b981', label: '3D Printer' },
  camera: { icon: 'Camera', color: '#e11d48', label: 'Camera' },
  phone: { icon: 'Smartphone', color: '#f59e0b', label: 'Phone' },
  iot: { icon: 'Home', color: '#8b5cf6', label: 'IoT' },
  arm: { icon: 'Grab', color: '#f97316', label: 'Robot Arm' },
  cnc: { icon: 'Cog', color: '#64748b', label: 'CNC' },
  laser: { icon: 'Zap', color: '#ef4444', label: 'Laser' },
  agv: { icon: 'Truck', color: '#14b8a6', label: 'AGV' },
  sensor: { icon: 'Thermometer', color: '#f59e0b', label: 'Sensor' },
}

// ─── Device Action Buttons ────────────────────────────────────────
export const DEVICE_ACTIONS: Record<string, { action: string; label: string; variant: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' }[]> = {
  humanoid: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'stand_up', label: 'Stand Up', variant: 'default' },
    { action: 'sit_down', label: 'Sit Down', variant: 'outline' },
    { action: 'walk_forward', label: 'Walk Forward', variant: 'outline' },
    { action: 'wave', label: 'Wave', variant: 'outline' },
    { action: 'pick_up', label: 'Pick Up', variant: 'outline' },
    { action: 'get_camera_feed', label: 'Get Camera Feed', variant: 'secondary' },
  ],
  drone: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'arm', label: 'Arm', variant: 'default' },
    { action: 'takeoff', label: 'Takeoff', variant: 'default' },
    { action: 'land', label: 'Land', variant: 'outline' },
    { action: 'capture_photo', label: 'Capture Photo', variant: 'outline' },
    { action: 'return_home', label: 'Return Home', variant: 'outline' },
    { action: 'telemetry', label: 'Telemetry', variant: 'secondary' },
  ],
  printer_3d: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'start_print', label: 'Start Print', variant: 'default' },
    { action: 'pause', label: 'Pause', variant: 'outline' },
    { action: 'resume', label: 'Resume', variant: 'outline' },
    { action: 'cancel', label: 'Cancel', variant: 'outline' },
    { action: 'home', label: 'Home', variant: 'outline' },
    { action: 'status', label: 'Status', variant: 'secondary' },
  ],
  camera: [
    { action: 'capture_photo', label: 'Capture Photo', variant: 'default' },
    { action: 'capture_video', label: 'Capture Video', variant: 'outline' },
    { action: 'live_view', label: 'Live View', variant: 'outline' },
    { action: 'focus', label: 'Focus', variant: 'outline' },
    { action: 'settings', label: 'Settings', variant: 'secondary' },
  ],
  phone: [
    { action: 'screenshot', label: 'Screenshot', variant: 'default' },
    { action: 'tap', label: 'Tap', variant: 'outline' },
    { action: 'swipe', label: 'Swipe', variant: 'outline' },
    { action: 'open_app', label: 'Open App', variant: 'outline' },
    { action: 'read_screen', label: 'Read Screen', variant: 'secondary' },
    { action: 'mirror', label: 'Mirror', variant: 'secondary' },
  ],
  iot: [
    { action: 'discover', label: 'Discover', variant: 'default' },
    { action: 'turn_on', label: 'Turn On', variant: 'outline' },
    { action: 'turn_off', label: 'Turn Off', variant: 'outline' },
    { action: 'toggle', label: 'Toggle', variant: 'outline' },
    { action: 'set_temperature', label: 'Set Temperature', variant: 'outline' },
    { action: 'get_state', label: 'Get State', variant: 'secondary' },
  ],
  arm: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'home', label: 'Home', variant: 'default' },
    { action: 'grip', label: 'Grip', variant: 'outline' },
    { action: 'release', label: 'Release', variant: 'outline' },
    { action: 'move_to_pose', label: 'Move to Pose', variant: 'outline' },
    { action: 'get_position', label: 'Get Position', variant: 'secondary' },
  ],
  cnc: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'home', label: 'Home', variant: 'default' },
    { action: 'start_job', label: 'Start Job', variant: 'default' },
    { action: 'pause', label: 'Pause', variant: 'outline' },
    { action: 'stop', label: 'Stop', variant: 'outline' },
    { action: 'status', label: 'Status', variant: 'secondary' },
  ],
  laser: [
    { action: 'emergency_stop', label: 'Emergency Stop', variant: 'destructive' },
    { action: 'start_cut', label: 'Start Cut', variant: 'default' },
    { action: 'pause', label: 'Pause', variant: 'outline' },
    { action: 'stop', label: 'Stop', variant: 'outline' },
    { action: 'set_power', label: 'Set Power', variant: 'outline' },
  ],
  agv: [
    { action: 'navigate', label: 'Navigate', variant: 'default' },
    { action: 'dock', label: 'Dock', variant: 'outline' },
    { action: 'undock', label: 'Undock', variant: 'outline' },
    { action: 'load', label: 'Load', variant: 'outline' },
    { action: 'unload', label: 'Unload', variant: 'outline' },
    { action: 'get_map', label: 'Get Map', variant: 'secondary' },
  ],
  sensor: [
    { action: 'read_sensor', label: 'Read Sensor', variant: 'default' },
    { action: 'calibrate', label: 'Calibrate', variant: 'outline' },
    { action: 'get_history', label: 'Get History', variant: 'secondary' },
  ],
}

// ─── Status Colors ────────────────────────────────────────────────
export const STATUS_CONFIG: Record<string, { color: string; dotClass: string; label: string; glowClass: string }> = {
  connected: { color: '#10b981', dotClass: 'bg-emerald-400', label: 'Connected', glowClass: 'shadow-[0_0_15px_rgba(16,185,129,0.25)]' },
  busy: { color: '#f59e0b', dotClass: 'bg-amber-400', label: 'Busy', glowClass: 'shadow-[0_0_15px_rgba(245,158,11,0.25)]' },
  error: { color: '#ef4444', dotClass: 'bg-red-500', label: 'Error', glowClass: 'shadow-[0_0_15px_rgba(239,68,68,0.25)]' },
  disconnected: { color: '#64748b', dotClass: 'bg-slate-500', label: 'Disconnected', glowClass: '' },
}

// ─── Types ────────────────────────────────────────────────────────
export interface Device {
  id: string
  name: string
  type: string
  protocol: string
  connection: string
  status: string
  capabilities: string[]
  safetyCritical: boolean
  metadata: Record<string, unknown>
  lastSeen: string
}

export interface ActivityEntry {
  id: string
  level: string
  category: string
  message: string
  timestamp: string
  deviceId?: string
  deviceName?: string
}

export interface ChatMessageEntry {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  toolCalls?: unknown
  toolResults?: unknown
}

export interface CommandEntry {
  id: string
  action: string
  status: string
  latency?: number
  result?: string
  error?: string
  timestamp: string
}

interface HardwareStore {
  // State
  devices: Device[]
  activities: ActivityEntry[]
  chatMessages: ChatMessageEntry[]
  selectedDevice: Device | null
  deviceCommands: CommandEntry[]
  isLoading: boolean
  isDiscovering: boolean
  discoverResults: Device[]
  showDiscoverModal: boolean

  // Actions
  setDevices: (devices: Device[]) => void
  addDevice: (device: Device) => void
  removeDevice: (id: string) => void
  updateDevice: (id: string, updates: Partial<Device>) => void
  selectDevice: (device: Device | null) => void
  setActivities: (activities: ActivityEntry[]) => void
  addActivity: (activity: ActivityEntry) => void
  addChatMessage: (message: ChatMessageEntry) => void
  updateChatMessage: (id: string, updates: Partial<ChatMessageEntry>) => void
  setDeviceCommands: (commands: CommandEntry[]) => void
  setIsLoading: (loading: boolean) => void
  setIsDiscovering: (discovering: boolean) => void
  setDiscoverResults: (results: Device[]) => void
  setShowDiscoverModal: (show: boolean) => void
}

export const useHardwareStore = create<HardwareStore>((set) => ({
  // Initial state
  devices: [],
  activities: [],
  chatMessages: [
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Welcome to AI Hardware Orchestrator! I can help you control and monitor your connected devices. Try saying "Take a photo", "Check drone status", or "Scan room with drone and 3D print it".',
      timestamp: new Date().toISOString(),
    },
  ],
  selectedDevice: null,
  deviceCommands: [],
  isLoading: false,
  isDiscovering: false,
  discoverResults: [],
  showDiscoverModal: false,

  // Actions
  setDevices: (devices) => set({ devices }),

  addDevice: (device) =>
    set((state) => ({ devices: [...state.devices, device] })),

  removeDevice: (id) =>
    set((state) => ({ devices: state.devices.filter((d) => d.id !== id) })),

  updateDevice: (id, updates) =>
    set((state) => ({
      devices: state.devices.map((d) => (d.id === id ? { ...d, ...updates } : d)),
      selectedDevice:
        state.selectedDevice?.id === id
          ? { ...state.selectedDevice, ...updates }
          : state.selectedDevice,
    })),

  selectDevice: (device) => set({ selectedDevice: device }),

  setActivities: (activities) => set({ activities }),

  addActivity: (activity) =>
    set((state) => ({
      activities: [activity, ...state.activities].slice(0, 100),
    })),

  addChatMessage: (message) =>
    set((state) => ({ chatMessages: [...state.chatMessages, message] })),

  updateChatMessage: (id, updates) =>
    set((state) => ({
      chatMessages: state.chatMessages.map((m) =>
        m.id === id ? { ...m, ...updates } : m
      ),
    })),

  setDeviceCommands: (commands) => set({ deviceCommands: commands }),

  setIsLoading: (loading) => set({ isLoading: loading }),
  setIsDiscovering: (discovering) => set({ isDiscovering: discovering }),
  setDiscoverResults: (results) => set({ discoverResults: results }),
  setShowDiscoverModal: (show) => set({ showDiscoverModal: show }),
}))
