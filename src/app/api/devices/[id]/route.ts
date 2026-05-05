import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const device = await db.device.findUnique({
      where: { id },
      include: {
        commands: { take: 20, orderBy: { createdAt: 'desc' } },
        activities: { take: 20, orderBy: { createdAt: 'desc' } },
        workflowSteps: { take: 10, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!device) {
      return NextResponse.json({ success: false, error: 'Device not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: device });
  } catch (error) {
    console.error('Failed to fetch device:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch device' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await db.device.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete device:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete device' }, { status: 500 });
  }
}
