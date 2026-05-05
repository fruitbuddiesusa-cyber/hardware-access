import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const devices = await db.device.findMany({
      orderBy: { lastSeen: 'desc' },
      include: {
        commands: { take: 5, orderBy: { createdAt: 'desc' } },
        activities: { take: 5, orderBy: { createdAt: 'desc' } },
      },
    });
    return NextResponse.json({ success: true, data: devices });
  } catch (error) {
    console.error('Failed to fetch devices:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch devices' }, { status: 500 });
  }
}
