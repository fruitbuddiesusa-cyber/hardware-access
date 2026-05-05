/**
 * LLM Engine — AI Brain for the Hardware Orchestrator
 * PDF Spec Section 9-10: Natural Language → Device Commands
 */

import ZAI from 'z-ai-web-dev-sdk';
import { db } from '@/lib/db';
import { simulateDeviceAction } from '@/lib/device-simulation';

// ─── Types ─────────────────────────────────────────────────────────────
export interface ProcessedCommand {
  response: string;
  actions: ActionExecution[];
  workflowId?: string;
}

export interface ActionExecution {
  deviceId: string;
  deviceName?: string;
  action: string;
  params: Record<string, unknown>;
  success: boolean;
  result?: Record<string, unknown>;
  error?: string;
}

// ─── System Prompt Builder ─────────────────────────────────────────────
async function buildSystemPrompt(): Promise<string> {
  const devices = await db.device.findMany({
    where: { status: { in: ['connected', 'busy'] } },
    select: { id: true, name: true, type: true, protocol: true, capabilities: true, connection: true },
  });

  const deviceList = devices.map((d) => {
    let caps: string[] = [];
    try { caps = JSON.parse(d.capabilities || '[]'); } catch { /* ignore */ }
    return `- ID: ${d.id} | Name: ${d.name} | Type: ${d.type} | Protocol: ${d.protocol} | Connection: ${d.connection} | Capabilities: ${caps.join(', ')}`;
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
Response: "I'll fly the drone up and capture an aerial photo! [ACTION]{"device":"DRONE_ID","action":"takeoff","params":{"altitude":20}}[/ACTION][ACTION]{"device":"DRONE_ID","action":"capture","params":{}}[/ACTION]"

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

// ─── Action Parser ─────────────────────────────────────────────────────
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

// ─── Action Executor ───────────────────────────────────────────────────
async function executeDeviceAction(
  deviceId: string,
  action: string,
  params: Record<string, unknown>,
  workflowId?: string
): Promise<ActionExecution> {
  try {
    const device = await db.device.findUnique({ where: { id: deviceId } });
    if (!device) {
      return { deviceId, action, params, success: false, error: `Device with ID "${deviceId}" not found` };
    }

    if (device.status === 'disconnected') {
      return { deviceId, action, params, success: false, error: `Device "${device.name}" is disconnected`, deviceName: device.name };
    }

    const startTime = Date.now();

    // Create command record
    const command = await db.deviceCommand.create({
      data: {
        deviceId,
        workflowId: workflowId || null,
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
    const latency = Date.now() - startTime;

    // Update command with result
    await db.deviceCommand.update({
      where: { id: command.id },
      data: {
        status: simResult.success ? 'success' : 'failed',
        result: JSON.stringify(simResult.data),
        error: simResult.success ? null : (simResult.message as string),
        latency,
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
        workflowId: workflowId || null,
        level: simResult.success ? 'info' : 'error',
        category: 'device',
        message: `${device.name}: ${simResult.message}`,
        details: JSON.stringify({ action, commandId: command.id, result: simResult.data, latency }),
      },
    });

    return {
      deviceId,
      action,
      params,
      success: true,
      result: simResult.data as Record<string, unknown>,
      deviceName: device.name,
    };
  } catch (error) {
    console.error('Action execution error:', error);
    return { deviceId, action, params, success: false, error: 'Internal error executing action' };
  }
}

// ─── Main Command Processor ────────────────────────────────────────────
export async function processCommand(
  message: string,
  sessionId?: string
): Promise<ProcessedCommand> {
  // Create or use existing workflow
  let workflowId = sessionId;

  if (!workflowId) {
    if (db.workflow) {
      try {
        const workflow = await db.workflow.create({
          data: {
            name: message.slice(0, 50) + (message.length > 50 ? '...' : ''),
            description: 'Chat-initiated workflow',
            trigger: 'user_request',
            request: message,
          },
        });
        workflowId = workflow.id;
      } catch {
        // Workflow creation failed, continue without workflow tracking
      }
    }
  }

  // Save user message
  await db.chatMessage.create({
    data: {
      workflowId: workflowId || null,
      role: 'user',
      content: message,
    },
  });

  // Get previous messages in this workflow for context
  const previousMessages = workflowId
    ? await db.chatMessage.findMany({
        where: { workflowId },
        orderBy: { createdAt: 'asc' },
      })
    : [];

  // Build conversation history for LLM
  const chatHistory = previousMessages.map((m) => ({
    role: m.role as 'user' | 'assistant' | 'system',
    content: m.content,
  }));

  // Build system prompt with device info
  const systemPrompt = await buildSystemPrompt();

  // Call LLM via z-ai-web-dev-sdk
  const zai = await ZAI.create();
  const chatMessages = [
    { role: 'system' as const, content: systemPrompt },
    ...chatHistory,
  ];

  const llmResponse = await zai.chat.completions.create({
    messages: chatMessages,
  });

  const assistantContent = llmResponse.choices?.[0]?.message?.content || 'I\'m sorry, I couldn\'t process that request.';

  // Parse actions from the LLM response
  const parsedActions = parseActions(assistantContent);

  // Execute each action
  const actionResults: ActionExecution[] = [];

  for (const act of parsedActions) {
    const result = await executeDeviceAction(act.device, act.action, act.params, workflowId);
    actionResults.push(result);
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
      actionSummary += '\n\n**Actions executed:**\n';
      for (const a of successfulActions) {
        actionSummary += `- ${a.deviceName || a.device}: **${a.action}** — ${JSON.stringify(a.result?.data || a.result || {}).slice(0, 100)}\n`;
      }
    }

    if (failedActions.length > 0) {
      actionSummary += '\n\n**Failed actions:**\n';
      for (const a of failedActions) {
        actionSummary += `- ${a.deviceName || a.device}: **${a.action}** — ${a.error}\n`;
      }
    }
  }

  const fullResponse = cleanResponse + actionSummary;

  // Save assistant message with tool call info
  await db.chatMessage.create({
    data: {
      workflowId: workflowId || null,
      role: 'assistant',
      content: fullResponse,
      toolCalls: actionResults.length > 0 ? JSON.stringify(actionResults) : null,
    },
  });

  // Update workflow if actions were executed
  if (actionResults.length > 0 && workflowId && db.workflow) {
    try {
      await db.workflow.update({
        where: { id: workflowId },
        data: {
          status: actionResults.every(a => a.success) ? 'completed' : 'failed',
          result: JSON.stringify(actionResults),
          completedAt: new Date(),
        },
      });
    } catch {
      // Workflow update failed, non-critical
    }
  }

  // Log chat activity
  await db.activityLog.create({
    data: {
      workflowId: workflowId || null,
      level: 'info',
      category: 'workflow',
      message: `Chat command: "${message.slice(0, 80)}"`,
      details: JSON.stringify({
        workflowId,
        actionsExecuted: actionResults.length,
        successCount: actionResults.filter((a) => a.success).length,
      }),
    },
  });

  return {
    response: fullResponse,
    actions: actionResults,
    workflowId,
  };
}
