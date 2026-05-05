import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const [devices, workflows, activities, commands] = await Promise.all([
      db.device.findMany(),
      db.workflow.findMany(),
      db.activityLog.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
      db.deviceCommand.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
    ]);

    const deviceStatusCounts = devices.reduce((acc, d) => {
      acc[d.status] = (acc[d.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const workflowStatusCounts = workflows.reduce((acc, w) => {
      acc[w.status] = (acc[w.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const safetyCriticalCount = devices.filter((d) => d.safetyCritical).length;

    return NextResponse.json({
      success: true,
      data: {
        devices: {
          total: devices.length,
          byStatus: deviceStatusCounts,
          safetyCritical: safetyCriticalCount,
          byType: devices.reduce((acc, d) => { acc[d.type] = (acc[d.type] || 0) + 1; return acc; }, {} as Record<string, number>),
        },
        workflows: {
          total: workflows.length,
          byStatus: workflowStatusCounts,
          active: workflows.filter((w) => w.status === 'running').length,
        },
        recentActivity: activities.length,
        recentCommands: commands.length,
        version: '2.0.0',
        uptime: process.uptime(),
      },
    });
  } catch (error) {
    console.error('Failed to get system status:', error);
    return NextResponse.json({ success: false, error: 'Failed to get system status' }, { status: 500 });
  }
}
