import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Demo devices to seed
const DEMO_DEVICES = [
  {
    name: 'Canon EOS R5',
    type: 'camera',
    brand: 'Canon',
    connection: 'usb',
    status: 'connected',
    capabilities: JSON.stringify(['capture_photo', 'capture_video', 'live_view', 'change_settings', 'zoom', 'focus']),
    port: '/dev/usb3',
    vendorId: '0x04A9',
    productId: '0x3220',
    battery: '78%',
    metadata: JSON.stringify({
      sensor: '45MP Full-Frame CMOS',
      iso: '100-51200',
      shutterSpeed: '1/8000 - 30s',
      video: '8K RAW / 4K 120fps',
      storage: 'CFexpress + SD',
      currentMode: 'photo',
      settings: { iso: '400', shutter: '1/200', aperture: 'f/2.8', whiteBalance: 'auto' },
    }),
    icon: 'Camera',
    color: '#e11d48',
  },
  {
    name: 'Ender 3 Pro',
    type: 'printer_3d',
    brand: 'Creality',
    connection: 'serial',
    status: 'connected',
    capabilities: JSON.stringify(['start_print', 'pause', 'resume', 'cancel', 'move', 'temperature', 'home', 'status']),
    port: '/dev/ttyUSB0',
    vendorId: '0x1A86',
    productId: '0x7523',
    battery: null,
    metadata: JSON.stringify({
      buildVolume: '220x220x250mm',
      nozzleDiameter: '0.4mm',
      maxTemp: '260°C',
      bedMaxTemp: '110°C',
      firmware: 'Marlin 2.1.2',
      filament: 'PLA',
      currentJob: null,
      nozzleTemp: 28,
      bedTemp: 25,
    }),
    icon: 'Printer',
    color: '#10b981',
  },
  {
    name: 'DJI Mini 4 Pro',
    type: 'drone',
    brand: 'DJI',
    connection: 'wifi',
    status: 'connected',
    capabilities: JSON.stringify(['arm', 'takeoff', 'land', 'goto', 'capture', 'return', 'set_speed', 'telemetry']),
    port: '192.168.1.120',
    vendorId: null,
    productId: null,
    battery: '92%',
    metadata: JSON.stringify({
      model: 'DJI Mini 4 Pro',
      weight: '249g',
      maxFlightTime: '34 min',
      maxSpeed: '16 m/s',
      maxAltitude: '4000m',
      camera: '4K/60fps HDR',
      gps: { lat: 37.7749, lng: -122.4194 },
      altitude: 0,
      armed: false,
      flightMode: 'GPS',
      satellites: 14,
    }),
    icon: 'Navigation',
    color: '#06b6d4',
  },
  {
    name: 'Logitech C920',
    type: 'webcam',
    brand: 'Logitech',
    connection: 'usb',
    status: 'connected',
    capabilities: JSON.stringify(['capture_photo', 'start_stream', 'stop_stream']),
    port: '/dev/video0',
    vendorId: '0x046D',
    productId: '0x0825',
    battery: null,
    metadata: JSON.stringify({
      resolution: '1920x1080',
      frameRate: '30fps',
      fov: '78°',
      autofocus: true,
      mic: 'built-in stereo',
      streaming: false,
    }),
    icon: 'Video',
    color: '#14b8a6',
  },
  {
    name: 'Arduino Uno R4',
    type: 'microcontroller',
    brand: 'Arduino',
    connection: 'usb',
    status: 'connected',
    capabilities: JSON.stringify(['digital_write', 'analog_write', 'analog_read', 'upload_code']),
    port: '/dev/ttyACM1',
    vendorId: '0x2341',
    productId: '0x0043',
    battery: null,
    metadata: JSON.stringify({
      board: 'UNO R4 WiFi',
      processor: 'RA4M1 (Arm Cortex-M4)',
      clockSpeed: '48MHz',
      flashMemory: '256KB',
      sram: '32KB',
      digitalPins: 14,
      analogPins: 6,
      wifi: true,
      currentSketch: 'sensor_read.ino',
      pinStates: { D2: 'HIGH', D3: 'LOW', D7: 'HIGH', D13: 'LOW' },
    }),
    icon: 'Cpu',
    color: '#0ea5e9',
  },
  {
    name: 'uArm Swift Pro',
    type: 'robot_arm',
    brand: 'UFACTORY',
    connection: 'usb',
    status: 'connected',
    capabilities: JSON.stringify(['move', 'grab', 'release', 'home']),
    port: '/dev/ttyUSB2',
    vendorId: '0x0483',
    productId: '0x5740',
    battery: null,
    metadata: JSON.stringify({
      reach: '280mm',
      payload: '500g',
      repeatability: '0.2mm',
      axes: 4,
      currentPose: { j1: 0, j2: 45, j3: -30, j4: 0 },
      gripperType: 'suction',
      speed: '50%',
      homed: true,
    }),
    icon: 'Grab',
    color: '#ec4899',
  },
  {
    name: 'HP LaserJet Pro M404n',
    type: 'printer',
    brand: 'HP',
    connection: 'wifi',
    status: 'connected',
    capabilities: JSON.stringify(['print', 'scan', 'status']),
    port: '192.168.1.50',
    vendorId: null,
    productId: null,
    battery: null,
    metadata: JSON.stringify({
      model: 'LaserJet Pro M404n',
      type: 'Laser',
      colorSupport: false,
      duplex: true,
      tray1: '250 sheets',
      tray2: 'optional',
      tonerLevel: '72%',
      totalPages: 12847,
      network: { ip: '192.168.1.50', mac: '00:1A:4B:12:34:56' },
    }),
    icon: 'FileText',
    color: '#64748b',
  },
  {
    name: 'DHT22 Sensor',
    type: 'sensor',
    brand: 'AOSONG',
    connection: 'bluetooth',
    status: 'connected',
    capabilities: JSON.stringify(['read', 'calibrate', 'configure']),
    port: 'BT:A4:CF:12:34:56',
    vendorId: null,
    productId: null,
    battery: '85%',
    metadata: JSON.stringify({
      type: 'Temperature + Humidity',
      tempRange: '-40°C to 80°C',
      humidityRange: '0-100%',
      accuracy: { temp: '±0.5°C', humidity: '±2%' },
      resolution: { temp: '0.1°C', humidity: '0.1%' },
      sampleRate: '0.5 Hz',
      lastReading: {
        temperature: '23.4°C',
        humidity: '45.2%',
        timestamp: new Date().toISOString(),
      },
      connectedTo: 'Arduino Uno R4 (Pin D2)',
    }),
    icon: 'Thermometer',
    color: '#f59e0b',
  },
];

// POST /api/seed - Seed demo data
export async function POST() {
  try {
    // Check if devices already exist
    const existingCount = await db.device.count();

    // Clear existing data
    if (existingCount > 0) {
      await db.activityLog.deleteMany();
      await db.deviceCommand.deleteMany();
      await db.chatMessage.deleteMany();
      await db.chatSession.deleteMany();
      await db.device.deleteMany();
    }

    // Create demo devices
    const createdDevices = await Promise.all(
      DEMO_DEVICES.map((deviceData) =>
        db.device.create({ data: deviceData })
      )
    );

    // Create initial activity logs for each device
    const activityLogs = createdDevices.map((device) =>
      db.activityLog.create({
        data: {
          deviceId: device.id,
          type: 'device_connected',
          message: `${device.name} (${device.brand}) connected via ${device.connection}`,
          details: JSON.stringify({
            type: device.type,
            connection: device.connection,
            capabilities: JSON.parse(device.capabilities),
          }),
        },
      })
    );

    await Promise.all(activityLogs);

    // Create a welcome chat session
    const session = await db.chatSession.create({
      data: {
        title: 'Welcome to AI Hardware Brain',
        messages: {
          create: [
            {
              role: 'system',
              content: 'AI Hardware Brain initialized. All devices connected and ready.',
            },
            {
              role: 'assistant',
              content: `🧠 **AI Hardware Brain is ready!**\n\nI've detected **${createdDevices.length} devices** connected to your system:\n\n${createdDevices.map((d) => `- 📷 ${d.name} (${d.type}) — ${d.connection}`).join('\n')}\n\nYou can ask me to control any of these devices. For example:\n- "Take a photo with the Canon"\n- "Check the 3D printer status"\n- "Fly the drone to 15 meters"\n- "Read the sensor data"\n- "Move the robot arm"\n\nWhat would you like to do?`,
            },
          ],
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        devicesCreated: createdDevices.length,
        sessionCreated: session.id,
        message: `Seeded ${createdDevices.length} demo devices and created welcome session`,
      },
    });
  } catch (error) {
    console.error('Failed to seed data:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to seed demo data' },
      { status: 500 }
    );
  }
}
