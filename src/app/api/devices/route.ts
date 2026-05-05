import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// GET /api/devices - List all devices
export async function GET() {
  try {
    const devices = await db.device.findMany({
      orderBy: { lastSeen: 'desc' },
      include: {
        _count: {
          select: { commands: true, activities: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: devices,
    });
  } catch (error) {
    console.error('Failed to fetch devices:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch devices' },
      { status: 500 }
    );
  }
}

// POST /api/devices - Add a new device
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      name,
      type,
      brand = 'Unknown',
      connection,
      status = 'disconnected',
      capabilities = [],
      port,
      vendorId,
      productId,
      battery,
      metadata = {},
      icon = 'Cpu',
      color = '#6366f1',
    } = body;

    if (!name || !type || !connection) {
      return NextResponse.json(
        { success: false, error: 'Name, type, and connection are required' },
        { status: 400 }
      );
    }

    const device = await db.device.create({
      data: {
        name,
        type,
        brand,
        connection,
        status,
        capabilities: JSON.stringify(capabilities),
        port,
        vendorId,
        productId,
        battery,
        metadata: JSON.stringify(metadata),
        icon,
        color,
      },
    });

    // Log activity
    await db.activityLog.create({
      data: {
        deviceId: device.id,
        type: 'device_connected',
        message: `${device.name} (${device.brand}) connected via ${device.connection}`,
        details: JSON.stringify({ type: device.type, connection: device.connection }),
      },
    });

    return NextResponse.json(
      { success: true, data: device },
      { status: 201 }
    );
  } catch (error) {
    console.error('Failed to create device:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create device' },
      { status: 500 }
    );
  }
}
