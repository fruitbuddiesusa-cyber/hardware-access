import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const workflow = await db.workflow.findUnique({ where: { id } });
    if (!workflow) {
      return NextResponse.json({ success: false, error: 'Workflow not found' }, { status: 404 });
    }

    await db.workflow.update({
      where: { id },
      data: { status: 'cancelled', completedAt: new Date() },
    });

    // Mark pending steps as skipped
    await db.workflowStep.updateMany({
      where: { workflowId: id, status: 'pending' },
      data: { status: 'failed', error: 'Workflow cancelled' },
    });

    await db.activityLog.create({
      data: {
        workflowId: id,
        level: 'warning',
        category: 'workflow',
        message: `Workflow "${workflow.name}" cancelled`,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to cancel workflow:', error);
    return NextResponse.json({ success: false, error: 'Failed to cancel workflow' }, { status: 500 });
  }
}
