import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const commands = await db.deviceCommand.findMany({
      take: 1000,
      orderBy: { createdAt: 'desc' },
    });

    const successfulCommands = commands.filter((c) => c.status === 'success');
    const failedCommands = commands.filter((c) => c.status === 'failed');
    const avgLatency = successfulCommands.length > 0
      ? successfulCommands.reduce((acc, c) => acc + (c.latency || 0), 0) / successfulCommands.length
      : 0;

    const byAction = commands.reduce((acc, c) => {
      if (!acc[c.action]) acc[c.action] = { count: 0, successCount: 0, avgLatency: 0, totalLatency: 0 };
      acc[c.action].count++;
      if (c.status === 'success') {
        acc[c.action].successCount++;
        acc[c.action].totalLatency += c.latency || 0;
      }
      return acc;
    }, {} as Record<string, { count: number; successCount: number; avgLatency: number; totalLatency: number }>);

    for (const key of Object.keys(byAction)) {
      byAction[key].avgLatency = byAction[key].successCount > 0
        ? Math.round(byAction[key].totalLatency / byAction[key].successCount)
        : 0;
    }

    return NextResponse.json({
      success: true,
      data: {
        totalCommands: commands.length,
        successfulCommands: successfulCommands.length,
        failedCommands: failedCommands.length,
        successRate: commands.length > 0 ? ((successfulCommands.length / commands.length) * 100).toFixed(1) : '0',
        averageLatencyMs: Math.round(avgLatency),
        byAction,
      },
    });
  } catch (error) {
    console.error('Failed to get metrics:', error);
    return NextResponse.json({ success: false, error: 'Failed to get metrics' }, { status: 500 });
  }
}
