import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createPluginInstance } from '@/hal/plugin-registry';
import { safetyEngine } from '@/hal/safety-engine';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const startTime = performance.now();

  try {
    const { id } = await params;
    const body = await request.json();
    const action = body.action as string;
    const actionParams = (body.params as Record<string, unknown>) || {};

    if (!action) {
      return NextResponse.json({ success: false, error: 'Action is required' }, { status: 400 });
    }

    // Find device
    const device = await db.device.findUnique({ where: { id } });
    if (!device) {
      return NextResponse.json({ success: false, error: 'Device not found' }, { status: 404 });
    }

    // Find matching plugin

    // Safety check
    const safetyResult = safetyEngine.checkAction(device.type, action, actionParams);
    if (!safetyResult.allowed) {
      await db.activityLog.create({
        data: {
          deviceId: device.id,
          level: 'warning',
          category: 'safety',
          message: `Action "${action}" blocked: ${safetyResult.blockedReasons.join(', ')}`,
          details: JSON.stringify({ action, params: actionParams, blockedReasons: safetyResult.blockedReasons }),
        },
      });
      return NextResponse.json({
        success: false,
        error: `Action blocked by safety system: ${safetyResult.blockedReasons.join(', ')}`,
        data: { safetyCheck: safetyResult },
      }, { status: 403 });
    }

    // Create a fresh plugin instance
    const plugin = createPluginInstance(device.type);
    if (!plugin) {
      return NextResponse.json(
        { success: false, error: `No plugin for device type "${device.type}"` },
        { status: 400 }
      );
    }

    await plugin.initialize({ deviceId: device.id, simulation: true });

    // Execute action
    const result = await plugin.executeAction(action, actionParams);
    const elapsed = performance.now() - startTime;

    // Log command to database
    const command = await db.deviceCommand.create({
      data: {
        deviceId: device.id,
        action,
        params: JSON.stringify(actionParams),
        status: result.success ? 'success' : 'failed',
        result: JSON.stringify(result.data),
        error: result.success ? null : result.message,
        latency: Math.round(elapsed),
      },
    });

    // Log activity
    await db.activityLog.create({
      data: {
        deviceId: device.id,
        level: result.success ? 'info' : 'error',
        category: 'device',
        message: result.success
          ? `${action} executed on ${device.name}`
          : `${action} failed on ${device.name}: ${result.message}`,
        details: JSON.stringify({ action, params: actionParams, result: result.data, latencyMs: elapsed }),
      },
    });

    // Update device last seen
    await db.device.update({
      where: { id: device.id },
      data: {
        lastSeen: new Date(),
        status: result.success ? (action === 'emergency_stop' ? 'disconnected' : device.status) : 'error',
      },
    });

    return NextResponse.json({
      success: result.success,
      data: { result, command, latencyMs: Math.round(elapsed) },
    });
  } catch (error) {
    console.error('Action execution error:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Action execution failed',
    }, { status: 500 });
  }
}
