import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { simulateDeviceAction } from '@/lib/device-simulation';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// Simulate a realistic delay for hardware operations
function simulateDelay(min = 100, max = 500): Promise<void> {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

// POST /api/devices/[id]/action - Execute a device action
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { action, params: actionParams = {} } = body;

    if (!action) {
      return NextResponse.json(
        { success: false, error: 'Action is required' },
        { status: 400 }
      );
    }

    // Find device
    const device = await db.device.findUnique({ where: { id } });
    if (!device) {
      return NextResponse.json(
        { success: false, error: 'Device not found' },
        { status: 404 }
      );
    }

    if (device.status === 'disconnected') {
      return NextResponse.json(
        { success: false, error: `Device "${device.name}" is disconnected. Please connect it first.` },
        { status: 400 }
      );
    }

    // Create command record as "pending"
    const command = await db.deviceCommand.create({
      data: {
        deviceId: id,
        action,
        params: JSON.stringify(actionParams),
        status: 'pending',
      },
    });

    // Update command to "executing"
    await db.deviceCommand.update({
      where: { id: command.id },
      data: { status: 'executing' },
    });

    // Update device status to "busy"
    await db.device.update({
      where: { id },
      data: { status: 'busy' },
    });

    // Simulate hardware delay
    await simulateDelay();

    // Execute simulated action using shared simulation logic
    const result = simulateDeviceAction(device.type, action, actionParams);

    // Update command with result
    await db.deviceCommand.update({
      where: { id: command.id },
      data: {
        status: result.success ? 'success' : 'failed',
        result: JSON.stringify(result.data),
        error: result.success ? null : (result.message as string),
      },
    });

    // Restore device status (simulate busy -> connected after action)
    await db.device.update({
      where: { id },
      data: { status: 'connected', lastSeen: new Date() },
    });

    // Log activity
    await db.activityLog.create({
      data: {
        deviceId: id,
        type: result.success ? 'command_completed' : 'command_failed',
        message: `${device.name}: ${result.message}`,
        details: JSON.stringify({
          action,
          commandId: command.id,
          result: result.data,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        commandId: command.id,
        action,
        deviceId: id,
        deviceName: device.name,
        result: result.data,
        message: result.message,
      },
    });
  } catch (error) {
    console.error('Failed to execute device action:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to execute device action' },
      { status: 500 }
    );
  }
}
