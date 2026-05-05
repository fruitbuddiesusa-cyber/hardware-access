import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import ZAI from 'z-ai-web-dev-sdk';
import { simulateDeviceAction } from '@/lib/device-simulation';

// Build the system prompt with dynamic device list
async function buildSystemPrompt(): Promise<string> {
  const devices = await db.device.findMany({
    where: { status: { in: ['connected', 'busy'] } },
    select: { id: true, name: true, type: true, brand: true, capabilities: true, connection: true },
  });

  const deviceList = devices.map((d) => {
    const caps = JSON.parse(d.capabilities || '[]');
    return `- ID: ${d.id} | Name: ${d.name} | Type: ${d.type} | Brand: ${d.brand} | Connection: ${d.connection} | Capabilities: ${caps.join(', ')}`;
  }).join('\n');

  return `You are the AI Brain of a Hardware Control Platform. You control real hardware devices connected to the system.

Available connected devices:
${deviceList || 'No devices currently connected.'}

When the user asks you to do something with hardware, you MUST respond with device actions using this format embedded in your response:
[ACTION]{"device":"device_id","action":"action_name","params":{...}}[/ACTION]

You can include multiple actions in a single response. Examples:

User: "Take a photo with the camera"
Response: "I'll capture a photo with the camera right away! [ACTION]{"device":"CAMERA_ID","action":"capture_photo","params":{"iso":"400","shutter":"1/200"}}[/ACTION]"

User: "Fly the drone to 20m and take a photo"
Response: "I'll fly the drone up and capture an aerial photo! [ACTION]{"device":"DRONE_ID","action":"takeoff","params":{"altitude":20}}[/ACTION][ACTION]{"device":"DRONE_ID","action":"capture","params":{"type":"photo"}}[/ACTION]"

User: "What's the 3D printer status?"
Response: "Let me check the 3D printer for you! [ACTION]{"device":"PRINTER_ID","action":"status","params":{}}[/ACTION]"

User: "Read the sensor data"
Response: "I'll read the sensor data now. [ACTION]{"device":"SENSOR_ID","action":"read","params":{}}[/ACTION]"

Important rules:
1. Always use the ACTUAL device ID from the available devices list above.
2. Use appropriate actions based on the device type and its capabilities.
3. If a device is not connected, tell the user and suggest they connect it first.
4. Be helpful and explain what you're doing.
5. For complex multi-step tasks, chain multiple actions.
6. If the user asks a general question (not hardware-related), answer normally without actions.
7. Always confirm actions after execution.
8. Be enthusiastic and knowledgeable about hardware!`;
}

// Parse [ACTION]...[/ACTION] blocks from LLM response
function parseActions(text: string): Array<{ device: string; action: string; params: Record<string, unknown> }> {
  const actions: Array<{ device: string; action: string; params: Record<string, unknown> }> = [];
  const regex = /\[ACTION\](.*?)\[\/ACTION\]/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      actions.push(parsed);
    } catch {
      console.error('Failed to parse action:', match[1]);
    }
  }

  return actions;
}

// Execute a device action directly using the shared simulation logic
async function executeDeviceAction(
  deviceId: string,
  action: string,
  params: Record<string, unknown>
): Promise<{ success: boolean; result?: Record<string, unknown>; error?: string; deviceName?: string }> {
  try {
    const device = await db.device.findUnique({ where: { id: deviceId } });
    if (!device) {
      return { success: false, error: `Device with ID "${deviceId}" not found` };
    }

    if (device.status === 'disconnected') {
      return { success: false, error: `Device "${device.name}" is disconnected`, deviceName: device.name };
    }

    // Create command record
    const command = await db.deviceCommand.create({
      data: {
        deviceId,
        action,
        params: JSON.stringify(params),
        status: 'executing',
      },
    });

    // Set device to busy
    await db.device.update({
      where: { id: deviceId },
      data: { status: 'busy' },
    });

    // Simulate hardware delay
    const delay = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, delay));

    // Execute simulated action using shared simulation logic
    const simResult = simulateDeviceAction(device.type, action, params);

    // Update command with result
    await db.deviceCommand.update({
      where: { id: command.id },
      data: {
        status: simResult.success ? 'success' : 'failed',
        result: JSON.stringify(simResult.data),
        error: simResult.success ? null : (simResult.message as string),
      },
    });

    // Restore device to connected
    await db.device.update({
      where: { id: deviceId },
      data: { status: 'connected', lastSeen: new Date() },
    });

    // Log activity
    await db.activityLog.create({
      data: {
        deviceId,
        type: simResult.success ? 'command_completed' : 'command_failed',
        message: `${device.name}: ${simResult.message}`,
        details: JSON.stringify({ action, commandId: command.id, result: simResult.data }),
      },
    });

    return {
      success: true,
      result: simResult.data as Record<string, unknown>,
      deviceName: device.name,
    };
  } catch (error) {
    console.error('Action execution error:', error);
    return { success: false, error: 'Internal error executing action' };
  }
}

// POST /api/chat - AI Chat + Hardware Control
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { message, sessionId } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Message is required' },
        { status: 400 }
      );
    }

    // Get or create session
    let session;
    if (sessionId) {
      session = await db.chatSession.findUnique({
        where: { id: sessionId },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
      if (!session) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }
    } else {
      session = await db.chatSession.create({
        data: {
          title: message.slice(0, 50) + (message.length > 50 ? '...' : ''),
        },
        include: { messages: true },
      });
    }

    // Save user message
    await db.chatMessage.create({
      data: {
        sessionId: session.id,
        role: 'user',
        content: message,
      },
    });

    // Build conversation history for LLM
    const previousMessages = session.messages.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    // Build system prompt with device info
    const systemPrompt = await buildSystemPrompt();

    // Call LLM via z-ai-web-dev-sdk
    const zai = await ZAI.create();
    const chatMessages = [
      { role: 'system' as const, content: systemPrompt },
      ...previousMessages,
      { role: 'user' as const, content: message },
    ];

    const llmResponse = await zai.chat.completions.create({
      messages: chatMessages,
    });

    const assistantContent = llmResponse.choices?.[0]?.message?.content || 'I\'m sorry, I couldn\'t process that request.';

    // Parse actions from the LLM response
    const actions = parseActions(assistantContent);

    // Execute each action
    const actionResults: Array<{
      device: string;
      action: string;
      params: Record<string, unknown>;
      success: boolean;
      result?: Record<string, unknown>;
      error?: string;
      deviceName?: string;
    }> = [];

    for (const action of actions) {
      const result = await executeDeviceAction(action.device, action.action, action.params);
      actionResults.push({
        ...action,
        ...result,
      });
    }

    // Clean the response by removing [ACTION] tags for display
    const cleanResponse = assistantContent
      .replace(/\[ACTION\].*?\[\/ACTION\]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // Build action summary to append to response
    let actionSummary = '';
    if (actionResults.length > 0) {
      const successfulActions = actionResults.filter((a) => a.success);
      const failedActions = actionResults.filter((a) => !a.success);

      if (successfulActions.length > 0) {
        actionSummary += '\n\n✅ **Actions executed:**\n';
        for (const a of successfulActions) {
          actionSummary += `- ${a.deviceName || a.device}: **${a.action}** — ${JSON.stringify(a.result?.data || a.result || {}).slice(0, 100)}\n`;
        }
      }

      if (failedActions.length > 0) {
        actionSummary += '\n\n❌ **Failed actions:**\n';
        for (const a of failedActions) {
          actionSummary += `- ${a.deviceName || a.device}: **${a.action}** — ${a.error}\n`;
        }
      }
    }

    const fullResponse = cleanResponse + actionSummary;

    // Save assistant message with actions
    await db.chatMessage.create({
      data: {
        sessionId: session.id,
        role: 'assistant',
        content: fullResponse,
        actions: JSON.stringify(actionResults),
      },
    });

    // Update session timestamp
    await db.chatSession.update({
      where: { id: session.id },
      data: { updatedAt: new Date() },
    });

    // Log chat activity
    await db.activityLog.create({
      data: {
        type: 'chat',
        message: `Chat command: "${message.slice(0, 80)}"`,
        details: JSON.stringify({
          sessionId: session.id,
          actionsExecuted: actionResults.length,
          successCount: actionResults.filter((a) => a.success).length,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        response: fullResponse,
        actions: actionResults,
        sessionId: session.id,
      },
    });
  } catch (error) {
    console.error('Chat API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to process chat message' },
      { status: 500 }
    );
  }
}
