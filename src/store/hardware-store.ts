'use client'

import { create } from 'zustand'

// Types
export type DeviceType = 'camera' | 'printer3d' | 'drone' | 'webcam' | 'generic'
export type DeviceStatus = 'connected' | 'busy' | 'disconnected' | 'error'
export type ConnectionType = 'USB' | 'BT' | 'WiFi'

export interface DeviceMetric {
  label: string
  value: string | number
  unit?: string
  icon?: string
}

export interface Device {
  id: string
  name: string
  brand: string
  type: DeviceType
  status: DeviceStatus
  connectionType: ConnectionType
  metrics: DeviceMetric[]
  lastSeen: string
  firmware?: string
  serialNumber?: string
  ipAddress?: string
  capabilities?: string[]
  // UI fields from API
  icon?: string
  color?: string
  // Camera specific
  iso?: string
  shutterSpeed?: string
  aperture?: string
  capturing?: boolean
  // 3D Printer specific
  hotendTemp?: number
  bedTemp?: number
  targetHotendTemp?: number
  targetBedTemp?: number
  printProgress?: number
  printing?: boolean
  paused?: boolean
  posX?: number
  posY?: number
  posZ?: number
  // Drone specific
  battery?: number
  altitude?: number
  flying?: boolean
  gpsLat?: number
  gpsLng?: number
  speed?: number
  heading?: number
  // Generic
  powerOn?: boolean
  // Internal tracking for API type
  _apiType?: string
  _rawMetadata?: Record<string, unknown>
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  isLoading?: boolean
  deviceAction?: {
    type: string
    deviceId?: string
    result?: string
  }
}

export interface ActivityEntry {
  id: string
  type: 'success' | 'pending' | 'failed' | 'info'
  message: string
  timestamp: string
  deviceId?: string
  deviceName?: string
  action?: string
}

interface HardwareStore {
  // State
  devices: Device[]
  selectedDevice: Device | null
  chatMessages: ChatMessage[]
  activities: ActivityEntry[]
  isScanning: boolean
  isLoading: boolean
  discoverResults: Device[]
  showDiscoverModal: boolean

  // Actions
  setDevices: (devices: Device[]) => void
  addDevice: (device: Device) => void
  removeDevice: (id: string) => void
  updateDevice: (id: string, updates: Partial<Device>) => void
  selectDevice: (device: Device | null) => void
  setChatMessages: (messages: ChatMessage[]) => void
  addChatMessage: (message: ChatMessage) => void
  updateChatMessage: (id: string, updates: Partial<ChatMessage>) => void
  setActivities: (activities: ActivityEntry[]) => void
  addActivity: (activity: ActivityEntry) => void
  setIsScanning: (scanning: boolean) => void
  setIsLoading: (loading: boolean) => void
  setDiscoverResults: (results: Device[]) => void
  setShowDiscoverModal: (show: boolean) => void
}

export const useHardwareStore = create<HardwareStore>((set) => ({
  // Initial state
  devices: [],
  selectedDevice: null,
  chatMessages: [
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Welcome to AI Hardware Brain! I can help you control and monitor your connected devices. Try saying "Take a photo" or "Check drone status".',
      timestamp: new Date().toISOString(),
    }
  ],
  activities: [],
  isScanning: false,
  isLoading: false,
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

  setChatMessages: (messages) => set({ chatMessages: messages }),

  addChatMessage: (message) =>
    set((state) => ({ chatMessages: [...state.chatMessages, message] })),

  updateChatMessage: (id, updates) =>
    set((state) => ({
      chatMessages: state.chatMessages.map((m) =>
        m.id === id ? { ...m, ...updates } : m
      ),
    })),

  setActivities: (activities) => set({ activities }),

  addActivity: (activity) =>
    set((state) => ({
      activities: [activity, ...state.activities].slice(0, 50),
    })),

  setIsScanning: (scanning) => set({ isScanning: scanning }),
  setIsLoading: (loading) => set({ isLoading: loading }),
  setDiscoverResults: (results) => set({ discoverResults: results }),
  setShowDiscoverModal: (show) => set({ showDiscoverModal: show }),
}))
