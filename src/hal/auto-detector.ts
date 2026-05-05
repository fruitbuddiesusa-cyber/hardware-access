/**
 * Hardware Auto-Detector
 * PDF Spec Section 8: Automatically detect all connected hardware
 */

import type { DetectedDevice } from './types';
import { matchDevice } from './plugin-registry';

/**
 * Simulate USB device scanning
 * In production: uses pyusb/libusb to scan USB bus
 */
function scanUSB(): DetectedDevice[] {
  // Simulation: return common USB devices that could be connected
  const usbDevices: DetectedDevice[] = [
    {
      id: 'usb-canon-eos-r5',
      name: 'Canon EOS R5',
      type: 'camera',
      connection: 'usb',
      port: '/dev/bus/usb/001/004',
      vendorId: '0x04a9',
      productId: '0x32c4',
      matchedPlugin: 'camera-gphoto2',
      metadata: {
        usbClass: '0x06',
        usbSubclass: '0x01',
        interface: 'PTP',
      },
    },
    {
      id: 'usb-ender3-pro',
      name: 'Creality Ender 3 Pro',
      type: 'printer_3d',
      connection: 'serial',
      port: '/dev/ttyUSB0',
      vendorId: '0x1a86',
      productId: '0x7523',
      matchedPlugin: 'printer-octoprint',
      metadata: {
        baudRate: 115200,
        firmware: 'Marlin 2.1.2',
      },
    },
  ];

  return usbDevices;
}

/**
 * Simulate Serial port scanning
 * In production: uses pyserial to list available serial ports
 */
function scanSerial(): DetectedDevice[] {
  const serialDevices: DetectedDevice[] = [
    {
      id: 'serial-grbl-cnc',
      name: 'Generic GRBL CNC',
      type: 'cnc',
      connection: 'serial',
      port: '/dev/ttyUSB1',
      metadata: {
        baudRate: 115200,
        protocol: 'grbl',
      },
      matchedPlugin: 'cnc-grbl',
    },
  ];

  return serialDevices;
}

/**
 * Simulate Network device scanning
 * In production: uses mDNS/SSDP/port scanning
 */
function scanNetwork(): DetectedDevice[] {
  const networkDevices: DetectedDevice[] = [
    {
      id: 'net-octoprint-local',
      name: 'OctoPrint Server',
      type: 'printer_3d',
      connection: 'wifi',
      port: '5000',
      metadata: {
        url: 'http://192.168.1.100:5000',
        protocol: 'octoprint',
        apiVersion: '1.0.0',
      },
      matchedPlugin: 'printer-octoprint',
    },
    {
      id: 'net-homeassistant',
      name: 'Home Assistant',
      type: 'iot',
      connection: 'wifi',
      port: '8123',
      metadata: {
        url: 'http://192.168.1.50:8123',
        protocol: 'homeassistant',
        version: '2024.1',
      },
      matchedPlugin: 'iot-homeassistant',
    },
    {
      id: 'net-moonraker',
      name: 'Moonraker (Klipper)',
      type: 'printer_3d',
      connection: 'wifi',
      port: '7125',
      metadata: {
        url: 'http://192.168.1.101:7125',
        protocol: 'moonraker',
      },
      matchedPlugin: 'printer-octoprint',
    },
  ];

  return networkDevices;
}

/**
 * Simulate Bluetooth device scanning
 * In production: uses bleak/Bleak for BLE, PyBluez for Classic
 */
function scanBluetooth(): DetectedDevice[] {
  const btDevices: DetectedDevice[] = [
    {
      id: 'bt-dji-mini4',
      name: 'DJI Mini 4 Pro',
      type: 'drone',
      connection: 'bluetooth',
      metadata: {
        address: '4C:65:A8:D2:F1:B3',
        rssi: -45,
        protocol: 'dji_osmo',
      },
    },
    {
      id: 'bt-sensor-dht22',
      name: 'DHT22 Sensor',
      type: 'sensor',
      connection: 'bluetooth',
      metadata: {
        address: '3C:61:05:21:8A:E4',
        rssi: -62,
        protocol: 'ble',
        serviceUuid: '181a',
      },
      matchedPlugin: 'sensor-generic',
    },
  ];

  return btDevices;
}

/**
 * Simulate ROS 2 discovery
 * In production: uses ros2 node/topic list
 */
function scanROS2(): DetectedDevice[] {
  const ros2Devices: DetectedDevice[] = [
    {
      id: 'ros2-unitree-g1',
      name: 'Unitree G1',
      type: 'humanoid',
      connection: 'wifi',
      metadata: {
        protocol: 'unitree_sdk2',
        rosDomain: 0,
        nodes: ['/g1/controller', '/g1/state_publisher'],
      },
      matchedPlugin: 'humanoid-unitree-g1',
    },
  ];

  return ros2Devices;
}

/**
 * Run full detection scan across all transport methods
 */
export function runFullScan(): DetectedDevice[] {
  const allDevices: DetectedDevice[] = [
    ...scanUSB(),
    ...scanSerial(),
    ...scanNetwork(),
    ...scanBluetooth(),
    ...scanROS2(),
  ];

  // Try to match unmatched devices with plugins
  for (const device of allDevices) {
    if (!device.matchedPlugin) {
      const match = matchDevice({
        protocol: device.metadata.protocol as string,
        vendorId: device.vendorId,
        port: device.port ? parseInt(device.port) : undefined,
      });
      if (match) {
        device.matchedPlugin = match.name;
      }
    }
  }

  return allDevices;
}

/**
 * Quick scan — only checks for changes since last full scan
 */
export function quickScan(): DetectedDevice[] {
  // In production: only scan for hotplug events
  // For now, return empty to indicate no new devices
  return [];
}
