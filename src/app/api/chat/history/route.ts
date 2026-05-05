import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function GET() {
  try {
    const messages = await db.chatMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ success: true, data: messages.reverse() });
  } catch (error) {
    console.error('Failed to fetch chat history:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch history' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await db.chatMessage.deleteMany({});
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to clear history:', error);
    return NextResponse.json({ success: false, error: 'Failed to clear history' }, { status: 500 });
  }
}
