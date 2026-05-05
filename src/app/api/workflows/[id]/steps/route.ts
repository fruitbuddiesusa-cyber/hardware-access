import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const steps = await db.workflowStep.findMany({
      where: { workflowId: id },
      orderBy: { order: 'asc' },
      include: { device: { select: { id: true, name: true, type: true } } },
    });
    return NextResponse.json({ success: true, data: steps });
  } catch (error) {
    console.error('Failed to fetch workflow steps:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch steps' }, { status: 500 });
  }
}
