import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { runFullScan } from '@/hal/auto-detector';

export async function POST() {
  try {
    // Run auto-detection scan
    const detectedDevices = runFullScan();

    let created = 0;
    let updated = 0;

    for (const detected of detectedDevices) {
      // Check if device already exists
      const existing = await db.device.findFirst({
        where: {
          type: detected.type,
          OR: [
            { name: detected.name },
            ...(detected.port ? [{ metadata: { contains: detected.port } }] : []),
          ],
        },
      });

      if (existing) {
        // Update last seen
        await db.device.update({
          where: { id: existing.id },
          data: {
            lastSeen: new Date(),
            status: 'connected',
            metadata: JSON.stringify({
              ...JSON.parse(existing.metadata || '{}'),
              ...detected.metadata,
              detectedAt: new Date().toISOString(),
            }),
          },
        });
        updated++;
      } else {
        // Create new device
        await db.device.create({
          data: {
            name: detected.name,
            type: detected.type,
            protocol: (detected.metadata.protocol as string) || 'unknown',
            connection: detected.connection,
            status: 'connected',
            capabilities: JSON.stringify([detected.type]),
            config: JSON.stringify({
              port: detected.port,
              vendorId: detected.vendorId,
              productId: detected.productId,
              pluginName: detected.matchedPlugin,
            }),
            metadata: JSON.stringify({
              ...detected.metadata,
              detectedAt: new Date().toISOString(),
            }),
            safetyCritical: ['humanoid', 'drone', 'arm', 'cnc', 'laser'].includes(detected.type),
          },
        });
        created++;
      }
    }

    // Log activity
    await db.activityLog.create({
      data: {
        level: 'info',
        category: 'system',
        message: `Device scan complete: ${created} new, ${updated} updated, ${detectedDevices.length} total detected`,
        details: JSON.stringify({ created, updated, total: detectedDevices.length }),
      },
    });

    const allDevices = await db.device.findMany({ orderBy: { lastSeen: 'desc' } });

    return NextResponse.json({
      success: true,
      data: { discovered: allDevices, created, updated, total: detectedDevices.length },
    });
  } catch (error) {
    console.error('Discovery error:', error);
    return NextResponse.json({ success: false, error: 'Discovery failed' }, { status: 500 });
  }
}
