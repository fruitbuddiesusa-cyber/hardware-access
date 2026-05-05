import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// GET /api/activities - Get recent activity logs
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 200);
    const type = searchParams.get('type'); // Filter by activity type
    const deviceId = searchParams.get('deviceId'); // Filter by device

    const where: Record<string, unknown> = {};
    if (type) where.type = type;
    if (deviceId) where.deviceId = deviceId;

    const activities = await db.activityLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        device: {
          select: {
            id: true,
            name: true,
            type: true,
            brand: true,
            icon: true,
            color: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: activities,
    });
  } catch (error) {
    console.error('Failed to fetch activities:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch activity logs' },
      { status: 500 }
    );
  }
}
