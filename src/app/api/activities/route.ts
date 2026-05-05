import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const limit = parseInt(searchParams.get('limit') || '100');
    const level = searchParams.get('level');
    const category = searchParams.get('category');

    const where: Record<string, unknown> = {};
    if (level) where.level = level;
    if (category) where.category = category;

    const activities = await db.activityLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        device: { select: { id: true, name: true, type: true } },
      },
    });

    return NextResponse.json({ success: true, data: activities });
  } catch (error) {
    console.error('Failed to fetch activities:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch activities' }, { status: 500 });
  }
}
