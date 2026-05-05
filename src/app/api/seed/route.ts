import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

const DEMO_DEVICES = [
  { name: 'Unitree G1', type: 'humanoid', protocol: 'unitree_sdk2', connection: 'wifi', status: 'connected', capabilities: '["MOVEMENT","MANIPULATION","VISION","AUDIO","LOCOMOTION"]', metadata: '{"manufacturer":"Unitree","model":"G1","battery":85,"position":{"x":0,"y":0,"z":0}}', safetyCritical: true },
  { name: 'DJI Mini 4 Pro', type: 'drone', protocol: 'mavlink', connection: 'wifi', status: 'connected', capabilities: '["MOVEMENT","VISION","SENSING","LOCOMOTION"]', metadata: '{"manufacturer":"DJI","model":"Mini 4 Pro","battery":92,"altitude":0,"gps":{"lat":37.7749,"lng":-122.4194}}', safetyCritical: true },
  { name: 'Creality Ender 3 V3', type: 'printer_3d', protocol: 'octoprint', connection: 'wifi', status: 'busy', capabilities: '["PRINTING","MANUFACTURING"]', metadata: '{"manufacturer":"Creality","model":"Ender 3 V3","nozzleTemp":210,"bedTemp":60,"progress":47,"firmware":"Klipper"}', safetyCritical: false },
  { name: 'Canon EOS R5', type: 'camera', protocol: 'gphoto2', connection: 'usb', status: 'connected', capabilities: '["VISION"]', metadata: '{"manufacturer":"Canon","model":"EOS R5","battery":85,"iso":"400","shutter":"1/125","aperture":"f/5.6"}', safetyCritical: false },
  { name: 'Samsung Galaxy S24', type: 'phone', protocol: 'adb', connection: 'usb', status: 'connected', capabilities: '["COMMUNICATION","VISION","MANIPULATION"]', metadata: '{"manufacturer":"Samsung","model":"Galaxy S24","battery":78,"screenOn":true}', safetyCritical: false },
  { name: 'Home Assistant', type: 'iot', protocol: 'homeassistant', connection: 'wifi', status: 'connected', capabilities: '["SENSING","CUSTOM"]', metadata: '{"url":"http://192.168.1.50:8123","entities":14,"version":"2024.1"}', safetyCritical: false },
  { name: 'UR5e Robot Arm', type: 'arm', protocol: 'ros2', connection: 'ethernet', status: 'connected', capabilities: '["MANIPULATION","MOVEMENT"]', metadata: '{"manufacturer":"Universal Robots","model":"UR5e","payload":"5kg","reach":"850mm"}', safetyCritical: true },
  { name: 'Shapeoko 5 Pro', type: 'cnc', protocol: 'grbl', connection: 'serial', status: 'connected', capabilities: '["MANUFACTURING","MOVEMENT"]', metadata: '{"manufacturer":"Carbide 3D","model":"Shapeoko 5 Pro","spindleRpm":0,"position":{"x":0,"y":0,"z":0}}', safetyCritical: true },
  { name: 'OMTech 80W Laser', type: 'laser', protocol: 'ruida', connection: 'usb', status: 'disconnected', capabilities: '["MANUFACTURING"]', metadata: '{"manufacturer":"OMTech","model":"80W CO2","power":0,"speed":0}', safetyCritical: true },
  { name: 'MiR250 AGV', type: 'agv', protocol: 'ros2', connection: 'wifi', status: 'connected', capabilities: '["MOVEMENT","LOCOMOTION","SENSING"]', metadata: '{"manufacturer":"MiR","model":"MiR250","battery":90,"position":{"x":5.2,"y":3.1,"theta":0}}', safetyCritical: false },
  { name: 'DHT22 Sensor Array', type: 'sensor', protocol: 'mqtt', connection: 'bluetooth', status: 'connected', capabilities: '["SENSING"]', metadata: '{"manufacturer":"AOSONG","model":"DHT22","lastReading":{"temperature":"23.4°C","humidity":"45.2%"}}', safetyCritical: false },
];

export async function POST() {
  try {
    // Clear existing data
    await db.deviceCommand.deleteMany({});
    await db.workflowStep.deleteMany({});
    await db.chatMessage.deleteMany({});
    await db.activityLog.deleteMany({});
    await db.workflow.deleteMany({});
    await db.device.deleteMany({});

    // Create demo devices
    const createdDevices = [];
    for (const deviceData of DEMO_DEVICES) {
      const device = await db.device.create({ data: deviceData as never });
      createdDevices.push(device);
    }

    // Create sample workflow
    const workflow = await db.workflow.create({
      data: {
        name: '3D Print This Room',
        description: 'Scan room with drone, generate 3D model, and print it',
        status: 'completed',
        trigger: 'user_request',
        request: 'Scan room with drone, then 3D print it',
        plan: JSON.stringify({
          type: 'workflow',
          steps: [
            { device: 'drone', action: 'takeoff', params: { altitude: 3 }, name: 'Drone takeoff' },
            { device: 'drone', action: 'fly_pattern', params: { pattern: 'circular' }, name: 'Scan room' },
            { device: 'drone', action: 'capture_photo', params: {}, name: 'Capture photos' },
            { device: 'drone', action: 'land', params: {}, name: 'Land drone' },
            { device: 'camera', action: 'reconstruct_3d', params: { quality: 'high' }, name: 'Generate 3D model' },
            { device: 'printer_3d', action: 'start_print', params: {}, name: 'Start 3D print' },
          ],
        }),
        result: JSON.stringify({ success: true, printJobId: 'demo-print-001' }),
        startedAt: new Date(Date.now() - 3600000),
        completedAt: new Date(),
      },
    });

    // Create workflow steps
    const stepNames = ['Drone takeoff', 'Scan room', 'Capture photos', 'Land drone', 'Generate 3D model', 'Start 3D print'];
    const droneDevice = createdDevices.find((d) => d.type === 'drone');
    const cameraDevice = createdDevices.find((d) => d.type === 'camera');
    const printerDevice = createdDevices.find((d) => d.type === 'printer_3d');

    for (let i = 0; i < stepNames.length; i++) {
      let deviceId = null;
      if (i < 4) deviceId = droneDevice?.id || null;
      else if (i === 4) deviceId = cameraDevice?.id || null;
      else deviceId = printerDevice?.id || null;

      await db.workflowStep.create({
        data: {
          workflowId: workflow.id,
          deviceId,
          order: i,
          name: stepNames[i],
          action: ['takeoff', 'fly_pattern', 'capture_photo', 'land', 'reconstruct_3d', 'start_print'][i],
          params: '{}',
          status: 'completed',
          result: '{"success":true}',
          startedAt: new Date(Date.now() - 3600000 + i * 600000),
          completedAt: new Date(Date.now() - 3600000 + (i + 1) * 600000),
        },
      });
    }

    // Create sample activities
    const activityMessages = [
      { level: 'info', category: 'system', message: 'System started' },
      { level: 'info', category: 'device', message: 'Unitree G1 connected via WiFi', deviceId: createdDevices[0]?.id },
      { level: 'info', category: 'device', message: 'DJI Mini 4 Pro connected via WiFi', deviceId: createdDevices[1]?.id },
      { level: 'info', category: 'device', message: 'Creality Ender 3 V3 connected — printing in progress', deviceId: createdDevices[2]?.id },
      { level: 'info', category: 'device', message: 'Canon EOS R5 connected via USB', deviceId: createdDevices[3]?.id },
      { level: 'info', category: 'workflow', message: 'Workflow "3D Print This Room" completed', workflowId: workflow.id },
      { level: 'info', category: 'device', message: 'capture_photo executed on Canon EOS R5', deviceId: createdDevices[3]?.id },
      { level: 'warning', category: 'safety', message: 'Drone altitude approaching limit (95m)' },
      { level: 'info', category: 'device', message: 'UR5e Robot Arm homed successfully', deviceId: createdDevices[6]?.id },
      { level: 'info', category: 'system', message: 'Device scan complete: 11 devices found' },
    ];

    for (const activity of activityMessages) {
      await db.activityLog.create({ data: activity as never });
    }

    return NextResponse.json({
      success: true,
      data: {
        message: `Seeded ${createdDevices.length} devices, 1 workflow, and ${activityMessages.length} activities`,
        deviceCount: createdDevices.length,
      },
    });
  } catch (error) {
    console.error('Seed error:', error);
    return NextResponse.json({ success: false, error: 'Seed failed' }, { status: 500 });
  }
}
