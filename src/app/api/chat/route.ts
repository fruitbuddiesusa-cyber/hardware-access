import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { processCommand } from '@/brain/llm-engine';
import { createPluginInstance } from '@/hal/plugin-registry';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const message = body.message as string;

    if (!message) {
      return NextResponse.json({ success: false, error: 'Message is required' }, { status: 400 });
    }

    // Get connected devices for context
    const devices = await db.device.findMany({ where: { status: { in: ['connected', 'busy'] } } });
    const connectedDevices = devices.map((d) => ({ id: d.id, type: d.type, name: d.name }));

    // Process command through LLM brain
    const brainResponse = await processCommand(message, { connectedDevices });

    // Save user message
    await db.chatMessage.create({
      data: {
        role: 'user',
        content: message,
        metadata: JSON.stringify({ connectedDevices: connectedDevices.length }),
      },
    });

    let executionResult = null;
    let workflowId = null;

    // Execute if it's a single action
    if (brainResponse.type === 'single' && brainResponse.device && brainResponse.action) {
      const matchingDevice = devices.find((d) => d.type === brainResponse.device);
      if (matchingDevice) {
        const plugin = createPluginInstance(matchingDevice.type);
        if (plugin) {
          await plugin.initialize({ deviceId: matchingDevice.id, simulation: true });
          const result = await plugin.executeAction(
            brainResponse.action,
            brainResponse.params || {}
          );
          executionResult = result;

          await db.deviceCommand.create({
            data: {
              deviceId: matchingDevice.id,
              action: brainResponse.action,
              params: JSON.stringify(brainResponse.params || {}),
              status: result.success ? 'success' : 'failed',
              result: JSON.stringify(result.data),
              error: result.success ? null : result.message,
            },
          });

          await db.activityLog.create({
            data: {
              deviceId: matchingDevice.id,
              level: result.success ? 'info' : 'error',
              category: 'device',
              message: `AI: ${brainResponse.action} on ${matchingDevice.name} — ${result.success ? 'Success' : result.message}`,
              details: JSON.stringify({ brainResponse, result: result.data }),
            },
          });
        }
      } else {
        executionResult = {
          success: false,
          data: {},
          message: `No connected ${brainResponse.device} device found`,
          latencyMs: 0,
          timestamp: Date.now(),
          warnings: [],
          nextSuggestedActions: ['discover_devices'],
        };
      }
    } else if (brainResponse.type === 'workflow' && brainResponse.steps) {
      // Create workflow
      const workflow = await db.workflow.create({
        data: {
          name: brainResponse.name || 'AI Workflow',
          description: message,
          status: 'running',
          trigger: 'user_request',
          request: message,
          plan: JSON.stringify(brainResponse),
        },
      });
      workflowId = workflow.id;

      // Create workflow steps
      for (let i = 0; i < brainResponse.steps.length; i++) {
        const step = brainResponse.steps[i];
        const matchingDevice = devices.find((d) => d.type === step.device);

        await db.workflowStep.create({
          data: {
            workflowId: workflow.id,
            deviceId: matchingDevice?.id || null,
            order: i,
            name: step.name || `Step ${i + 1}`,
            action: step.action,
            params: JSON.stringify(step.params || {}),
            status: 'pending',
          },
        });
      }

      // Execute steps sequentially
      const steps = await db.workflowStep.findMany({
        where: { workflowId: workflow.id },
        orderBy: { order: 'asc' },
      });

      for (const step of steps) {
        const currentWf = await db.workflow.findUnique({ where: { id: workflowId } });
        if (currentWf?.status === 'cancelled') break;

        await db.workflowStep.update({
          where: { id: step.id },
          data: { status: 'running', startedAt: new Date() },
        });

        if (step.deviceId) {
          const stepDevice = await db.device.findUnique({ where: { id: step.deviceId } });
          if (stepDevice) {
            const plugin = createPluginInstance(stepDevice.type);
            if (plugin) {
              await plugin.initialize({ deviceId: stepDevice.id, simulation: true });
              const result = await plugin.executeAction(step.action, JSON.parse(step.params || '{}'));

              await db.workflowStep.update({
                where: { id: step.id },
                data: {
                  status: result.success ? 'completed' : 'failed',
                  result: JSON.stringify(result.data),
                  error: result.success ? null : result.message,
                  completedAt: new Date(),
                },
              });

              await db.deviceCommand.create({
                data: {
                  deviceId: stepDevice.id,
                  workflowId: workflow.id,
                  stepId: step.id,
                  action: step.action,
                  params: step.params,
                  status: result.success ? 'success' : 'failed',
                  result: JSON.stringify(result.data),
                  error: result.success ? null : result.message,
                },
              });
            }
          }
        } else {
          await db.workflowStep.update({
            where: { id: step.id },
            data: { status: 'completed', completedAt: new Date() },
          });
        }
      }

      // Update workflow status
      const finalSteps = await db.workflowStep.findMany({ where: { workflowId: workflow.id } });
      const allCompleted = finalSteps.every((s) => s.status === 'completed');
      const anyFailed = finalSteps.some((s) => s.status === 'failed');

      await db.workflow.update({
        where: { id: workflow.id },
        data: {
          status: anyFailed ? 'failed' : allCompleted ? 'completed' : 'completed',
          completedAt: new Date(),
        },
      });

      executionResult = {
        workflowId: workflow.id,
        stepsCompleted: finalSteps.filter((s) => s.status === 'completed').length,
        totalSteps: finalSteps.length,
      };
    }

    // Save assistant response
    const assistantMessage = executionResult
      ? brainResponse.message || `Executed: ${brainResponse.action || 'workflow'}`
      : brainResponse.message;

    await db.chatMessage.create({
      data: {
        workflowId,
        role: 'assistant',
        content: assistantMessage,
        toolCalls: brainResponse.action ? JSON.stringify(brainResponse) : null,
        toolResults: executionResult ? JSON.stringify(executionResult) : null,
        metadata: JSON.stringify({ brainType: brainResponse.type }),
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        response: assistantMessage,
        brainResponse,
        executionResult,
        workflowId,
      },
    });
  } catch (error) {
    console.error('Chat error:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Chat processing failed',
    }, { status: 500 });
  }
}
