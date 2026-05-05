import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/devices/[id] - Get device details
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const device = await db.device.findUnique({
      where: { id },
      include: {
        commands: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });

    if (!device) {
      return NextResponse.json(
        { success: false, error: 'Device not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: device,
    });
  } catch (error) {
    console.error('Failed to fetch device:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch device' },
      { status: 500 }
    );
  }
}

// PATCH /api/devices/[id] - Update device
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await request.json();

    // Check if device exists
    const existing = await db.device.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Device not found' },
        { status: 404 }
      );
    }

    // Prepare update data — only allow specific fields
    const updateData: Record<string, unknown> = {};
    const allowedFields = ['name', 'type', 'brand', 'connection', 'status', 'port', 'vendorId', 'productId', 'battery', 'icon', 'color'];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    // Handle JSON fields
    if (body.capabilities !== undefined) {
      updateData.capabilities = JSON.stringify(body.capabilities);
    }
    if (body.metadata !== undefined) {
      updateData.metadata = JSON.stringify(body.metadata);
    }

    // Update lastSeen when status changes
    if (body.status) {
      updateData.lastSeen = new Date();
    }

    const device = await db.device.update({
      where: { id },
      data: updateData,
    });

    // Log status change activity
    if (body.status && body.status !== existing.status) {
      await db.activityLog.create({
        data: {
          deviceId: id,
          type: body.status === 'connected' ? 'device_connected' : 'device_disconnected',
          message: `${existing.name} status changed: ${existing.status} → ${body.status}`,
          details: JSON.stringify({ previousStatus: existing.status, newStatus: body.status }),
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: device,
    });
  } catch (error) {
    console.error('Failed to update device:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update device' },
      { status: 500 }
    );
  }
}

// DELETE /api/devices/[id] - Remove device
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;

    const existing = await db.device.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Device not found' },
        { status: 404 }
      );
    }

    // Log activity before deletion
    await db.activityLog.create({
      data: {
        deviceId: id,
        type: 'device_disconnected',
        message: `${existing.name} removed from system`,
        details: JSON.stringify({ name: existing.name, type: existing.type, brand: existing.brand }),
      },
    });

    await db.device.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      data: { message: 'Device removed successfully' },
    });
  } catch (error) {
    console.error('Failed to delete device:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete device' },
      { status: 500 }
    );
  }
}
