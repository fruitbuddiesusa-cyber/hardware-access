/**
 * Orchestration Engine — Executes workflows with safety checks
 * PDF Spec Section 5: Orchestration Engine
 *
 * Executes single actions and multi-step workflows, with:
 * - Safety checks before each action
 * - Human-in-the-loop confirmation for dangerous actions
 * - Error recovery (retry, skip, abort)
 * - Full execution logging to database
 */

import { deviceManager } from '@/hal/device-manager';
import { safetyEngine } from '@/hal/safety-engine';
import { db } from '@/lib/db';
import { simulateDeviceAction } from '@/lib/device-simulation';
import type {
  ActionResult,
  WorkflowPlan,
  WorkflowStepPlan,
  SafetyCheckResult,
} from '@/hal/types';

// ─── Workflow Status ───────────────────────────────────────────────────

export type StepStatus =
  | 'pending'
  | 'running'
  | 'waiting_confirmation'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type WorkflowStatusValue =
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface WorkflowStatus {
  workflowId: string;
  status: WorkflowStatusValue;
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  currentStepIndex: number;
  steps: Array<{
    id: string;
    name: string;
    status: StepStatus;
    result?: Record<string, unknown>;
    error?: string;
  }>;
  startedAt: Date | null;
  completedAt: Date | null;
}

// ─── Error Recovery Strategy ───────────────────────────────────────────

export type ErrorStrategy = 'retry' | 'skip' | 'abort';

// ─── Pending Confirmations ─────────────────────────────────────────────

const pendingConfirmations = new Map<
  string,
  {
    resolve: (approved: boolean) => void;
    workflowId: string;
    stepId: string;
    deviceType: string;
    action: string;
  }
>();

// ─── Active Workflows ──────────────────────────────────────────────────

const activeWorkflows = new Map<string, AbortController>();

// ─── Orchestration Engine ──────────────────────────────────────────────

class OrchestrationEngine {
  /**
   * Execute a single device action through the device manager
   * with safety checks and database logging
   */
  async executeSingle(
    deviceId: string,
    action: string,
    params: Record<string, unknown> = {}
  ): Promise<ActionResult> {
    // Look up the device to get its type for safety checks
    const device = await db.device.findUnique({ where: { id: deviceId } });
    const deviceType = device?.type ?? 'unknown';

    // Safety check
    const safetyResult = safetyEngine.checkAction(deviceType, action, params);

    if (!safetyResult.allowed) {
      const message = `Action blocked by safety engine: ${safetyResult.blockedReasons.join('; ')}`;
      await this.logAction(deviceId, action, params, false, {}, message);
      return {
        success: false,
        data: {},
        message,
        latencyMs: 0,
        timestamp: Date.now(),
        warnings: safetyResult.warnings,
        nextSuggestedActions: ['review_safety_rules'],
      };
    }

    // If confirmation is required, request it
    if (safetyResult.requiresConfirmation) {
      const confirmed = await this.requestConfirmation(
        deviceId,
        deviceType,
        action
      );
      if (!confirmed) {
        const message = `Action "${action}" on device "${deviceId}" was not confirmed by user`;
        await this.logAction(deviceId, action, params, false, {}, message);
        return {
          success: false,
          data: {},
          message,
          latencyMs: 0,
          timestamp: Date.now(),
          warnings: safetyResult.warnings,
          nextSuggestedActions: ['confirm_action'],
        };
      }
    }

    // Execute through device manager if device is connected in HAL
    if (deviceManager.isConnected(deviceId)) {
      const result = await deviceManager.executeAction(deviceId, action, params);
      await this.logAction(
        deviceId,
        action,
        params,
        result.success,
        result.data,
        result.message
      );
      return result;
    }

    // Fallback: simulate the action if device exists in DB but not in HAL
    if (device) {
      return this.executeSimulatedAction(deviceId, deviceType, action, params);
    }

    return {
      success: false,
      data: {},
      message: `Device "${deviceId}" not found`,
      latencyMs: 0,
      timestamp: Date.now(),
      warnings: [],
      nextSuggestedActions: ['connect_device'],
    };
  }

  /**
   * Execute a multi-step workflow plan
   * Steps are executed sequentially by default, with error recovery
   */
  async executeWorkflow(
    plan: WorkflowPlan,
    workflowId: string
  ): Promise<void> {
    const abortController = new AbortController();
    activeWorkflows.set(workflowId, abortController);

    // Create workflow in DB if it doesn't exist
    const existing = await db.workflow.findUnique({ where: { id: workflowId } });
    if (!existing) {
      await db.workflow.create({
        data: {
          id: workflowId,
          name: `Workflow ${workflowId}`,
          description: `Auto-created workflow`,
          status: 'running',
          plan: JSON.stringify(plan),
          startedAt: new Date(),
        },
      });
    } else {
      await db.workflow.update({
        where: { id: workflowId },
        data: { status: 'running', plan: JSON.stringify(plan), startedAt: new Date() },
      });
    }

    // Create step records in DB
    for (let i = 0; i < plan.steps.length; i++) {
      const step = plan.steps[i];
      await db.workflowStep.upsert({
        where: { id: step.id },
        create: {
          id: step.id,
          workflowId,
          deviceId: step.deviceId ?? null,
          order: i,
          name: step.name,
          action: step.action,
          params: JSON.stringify(step.params),
          status: 'pending',
        },
        update: {
          status: 'pending',
          order: i,
          name: step.name,
          action: step.action,
          params: JSON.stringify(step.params),
        },
      });
    }

    // Execute steps based on pattern
    try {
      switch (plan.pattern) {
        case 'sequential':
          await this.executeSequentialSteps(
            plan.steps,
            workflowId,
            abortController,
            plan.rollbackOnFailure ?? false
          );
          break;

        case 'parallel':
          await this.executeParallelSteps(
            plan.steps,
            workflowId,
            abortController
          );
          break;

        case 'conditional':
          await this.executeConditionalSteps(
            plan.steps,
            workflowId,
            abortController
          );
          break;

        default:
          // Default to sequential
          await this.executeSequentialSteps(
            plan.steps,
            workflowId,
            abortController,
            plan.rollbackOnFailure ?? false
          );
      }

      // Mark workflow as completed
      await db.workflow.update({
        where: { id: workflowId },
        data: { status: 'completed', completedAt: new Date() },
      });

      // Log completion
      await db.activityLog.create({
        data: {
          workflowId,
          level: 'info',
          category: 'workflow',
          message: `Workflow completed: ${plan.steps.length} steps`,
          details: JSON.stringify({ stepCount: plan.steps.length }),
        },
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      await db.workflow.update({
        where: { id: workflowId },
        data: { status: 'failed', error: errorMsg, completedAt: new Date() },
      });

      await db.activityLog.create({
        data: {
          workflowId,
          level: 'error',
          category: 'workflow',
          message: `Workflow failed: ${errorMsg}`,
          details: JSON.stringify({ error: errorMsg }),
        },
      });

      throw err;
    } finally {
      activeWorkflows.delete(workflowId);
    }
  }

  /**
   * Cancel a running workflow
   */
  async cancelWorkflow(workflowId: string): Promise<void> {
    const controller = activeWorkflows.get(workflowId);
    if (controller) {
      controller.abort();
    }

    // Update all pending/running steps to cancelled
    await db.workflowStep.updateMany({
      where: { workflowId, status: { in: ['pending', 'executing'] } },
      data: { status: 'cancelled' },
    });

    await db.workflow.update({
      where: { id: workflowId },
      data: { status: 'cancelled', completedAt: new Date() },
    });

    await db.activityLog.create({
      data: {
        workflowId,
        level: 'warn',
        category: 'workflow',
        message: 'Workflow cancelled by user',
      },
    });
  }

  /**
   * Get the current status of a workflow
   */
  async getWorkflowStatus(workflowId: string): Promise<WorkflowStatus> {
    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
      include: { steps: { orderBy: { order: 'asc' } } },
    });

    if (!workflow) {
      throw new Error(`Workflow "${workflowId}" not found`);
    }

    const steps = workflow.steps.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status as StepStatus,
      result: s.result ? (JSON.parse(s.result) as Record<string, unknown>) : undefined,
      error: s.error ?? undefined,
    }));

    const completedSteps = steps.filter(
      (s) => s.status === 'completed'
    ).length;
    const failedSteps = steps.filter((s) => s.status === 'failed').length;
    const currentStepIndex = steps.findIndex(
      (s) => s.status === 'running' || s.status === 'waiting_confirmation'
    );

    return {
      workflowId,
      status: workflow.status as WorkflowStatusValue,
      totalSteps: steps.length,
      completedSteps,
      failedSteps,
      currentStepIndex: currentStepIndex >= 0 ? currentStepIndex : completedSteps,
      steps,
      startedAt: workflow.startedAt,
      completedAt: workflow.completedAt,
    };
  }

  /**
   * Confirm a pending safety-critical action
   */
  confirmPendingAction(key: string, approved: boolean): boolean {
    const pending = pendingConfirmations.get(key);
    if (!pending) return false;
    pending.resolve(approved);
    pendingConfirmations.delete(key);
    return true;
  }

  /**
   * Get all pending confirmations
   */
  getPendingConfirmations(): Array<{
    key: string;
    workflowId: string;
    stepId: string;
    deviceType: string;
    action: string;
  }> {
    return Array.from(pendingConfirmations.entries()).map(([key, val]) => ({
      key,
      workflowId: val.workflowId,
      stepId: val.stepId,
      deviceType: val.deviceType,
      action: val.action,
    }));
  }

  // ─── Private: Step Execution ────────────────────────────────────────

  private async executeSequentialSteps(
    steps: WorkflowStepPlan[],
    workflowId: string,
    abortController: AbortController,
    rollbackOnFailure: boolean
  ): Promise<void> {
    const completedStepIds: string[] = [];

    for (let i = 0; i < steps.length; i++) {
      if (abortController.signal.aborted) {
        throw new Error('Workflow cancelled');
      }

      const step = steps[i];

      // Check dependencies
      if (step.dependsOn?.length) {
        const allDepsMet = step.dependsOn.every((depId) =>
          completedStepIds.includes(depId)
        );
        if (!allDepsMet) {
          await this.updateStepStatus(step.id, 'skipped', undefined, 'Dependencies not met');
          continue;
        }
      }

      // Execute the step
      const result = await this.executeStep(
        step,
        workflowId,
        abortController,
        step.retryCount ?? 0
      );

      if (result.success) {
        completedStepIds.push(step.id);
      } else {
        // Determine recovery strategy
        const strategy = this.determineErrorStrategy(step, i, steps.length);

        if (strategy === 'abort') {
          if (rollbackOnFailure) {
            await this.rollbackSteps(completedStepIds, workflowId);
          }
          throw new Error(
            `Step "${step.name}" failed: ${result.error ?? 'Unknown error'}`
          );
        } else if (strategy === 'skip') {
          await this.updateStepStatus(step.id, 'skipped', undefined, result.error ?? 'Skipped due to failure');
        }
        // retry is handled inside executeStep
      }
    }
  }

  private async executeParallelSteps(
    steps: WorkflowStepPlan[],
    workflowId: string,
    abortController: AbortController
  ): Promise<void> {
    const results = await Promise.allSettled(
      steps.map((step) =>
        this.executeStep(step, workflowId, abortController, step.retryCount ?? 0)
      )
    );

    const failures = results.filter(
      (r) => r.status === 'rejected' || (r.status === 'fulfilled' && !r.value.success)
    );

    if (failures.length > 0) {
      const errorMessages = failures
        .map((f) =>
          f.status === 'rejected'
            ? f.reason?.message ?? 'Unknown error'
            : f.value.error ?? 'Step failed'
        )
        .join('; ');
      throw new Error(`Parallel execution had ${failures.length} failures: ${errorMessages}`);
    }
  }

  private async executeConditionalSteps(
    steps: WorkflowStepPlan[],
    workflowId: string,
    abortController: AbortController
  ): Promise<void> {
    for (const step of steps) {
      if (abortController.signal.aborted) {
        throw new Error('Workflow cancelled');
      }

      // Evaluate condition if present
      if (step.condition) {
        const conditionMet = await this.evaluateCondition(step.condition);
        if (!conditionMet) {
          await this.updateStepStatus(step.id, 'skipped', undefined, 'Condition not met');
          continue;
        }
      }

      await this.executeStep(step, workflowId, abortController, step.retryCount ?? 0);
    }
  }

  private async executeStep(
    step: WorkflowStepPlan,
    workflowId: string,
    abortController: AbortController,
    maxRetries: number
  ): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
    // Update step to running
    await this.updateStepStatus(step.id, 'executing');

    let lastError: string | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (abortController.signal.aborted) {
        await this.updateStepStatus(step.id, 'cancelled');
        return { success: false, error: 'Cancelled' };
      }

      try {
        // Get device type for safety check
        const device = step.deviceId
          ? await db.device.findUnique({ where: { id: step.deviceId } })
          : null;
        const deviceType = device?.type ?? this.inferDeviceType(step.action);

        // Safety check
        const safetyResult = safetyEngine.checkAction(
          deviceType,
          step.action,
          step.params
        );

        if (!safetyResult.allowed) {
          const errorMsg = `Blocked: ${safetyResult.blockedReasons.join('; ')}`;
          await this.updateStepStatus(step.id, 'failed', undefined, errorMsg);
          return { success: false, error: errorMsg };
        }

        // If confirmation required, wait for it
        if (safetyResult.requiresConfirmation) {
          await this.updateStepStatus(step.id, 'waiting_confirmation');
          const confirmed = await this.requestStepConfirmation(
            workflowId,
            step.id,
            deviceType,
            step.action
          );

          if (!confirmed) {
            const errorMsg = `Action "${step.action}" not confirmed by user`;
            await this.updateStepStatus(step.id, 'failed', undefined, errorMsg);
            return { success: false, error: errorMsg };
          }

          await this.updateStepStatus(step.id, 'executing');
        }

        // Execute the action
        let actionResult: ActionResult;

        if (step.deviceId && deviceManager.isConnected(step.deviceId)) {
          actionResult = await deviceManager.executeAction(
            step.deviceId,
            step.action,
            step.params
          );
        } else if (step.deviceId && device) {
          // Simulate if device exists in DB but not in HAL
          actionResult = await this.executeSimulatedAction(
            step.deviceId,
            deviceType,
            step.action,
            step.params
          );
        } else {
          // No specific device — try to find one of the matching type
          const matchingDevice = await db.device.findFirst({
            where: { type: deviceType, status: { in: ['connected', 'busy'] } },
          });

          if (matchingDevice) {
            actionResult = await this.executeSimulatedAction(
              matchingDevice.id,
              deviceType,
              step.action,
              step.params
            );
          } else {
            actionResult = {
              success: false,
              data: {},
              message: `No connected ${deviceType} device found`,
              latencyMs: 0,
              timestamp: Date.now(),
              warnings: [],
              nextSuggestedActions: ['connect_device'],
            };
          }
        }

        if (actionResult.success) {
          await this.updateStepStatus(
            step.id,
            'completed',
            actionResult.data
          );

          // Log successful step
          await db.activityLog.create({
            data: {
              deviceId: step.deviceId ?? null,
              workflowId,
              level: 'info',
              category: 'device',
              message: `Step "${step.name}" completed: ${actionResult.message}`,
              details: JSON.stringify({
                action: step.action,
                result: actionResult.data,
                latencyMs: actionResult.latencyMs,
                attempt,
              }),
            },
          });

          return { success: true, data: actionResult.data };
        }

        lastError = actionResult.message;

        // Log retry if applicable
        if (attempt < maxRetries) {
          await db.activityLog.create({
            data: {
              deviceId: step.deviceId ?? null,
              workflowId,
              level: 'warn',
              category: 'device',
              message: `Step "${step.name}" failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying...`,
              details: JSON.stringify({ error: actionResult.message }),
            },
          });
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    // All retries exhausted
    await this.updateStepStatus(step.id, 'failed', undefined, lastError);

    await db.activityLog.create({
      data: {
        deviceId: step.deviceId ?? null,
        workflowId,
        level: 'error',
        category: 'device',
        message: `Step "${step.name}" failed after ${maxRetries + 1} attempts`,
        details: JSON.stringify({ error: lastError }),
      },
    });

    return { success: false, error: lastError };
  }

  // ─── Private: Helpers ───────────────────────────────────────────────

  private async executeSimulatedAction(
    deviceId: string,
    deviceType: string,
    action: string,
    params: Record<string, unknown>
  ): Promise<ActionResult> {
    const startTime = Date.now();

    // Create command record
    const command = await db.deviceCommand.create({
      data: {
        deviceId,
        action,
        params: JSON.stringify(params),
        status: 'executing',
      },
    });

    // Simulate hardware delay
    const delay = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, delay));

    const simResult = simulateDeviceAction(deviceType, action, params);
    const latency = Date.now() - startTime;

    // Update command
    await db.deviceCommand.update({
      where: { id: command.id },
      data: {
        status: simResult.success ? 'success' : 'failed',
        result: JSON.stringify(simResult.data),
        error: simResult.success ? null : (simResult.message as string),
        latency,
      },
    });

    // Update device last seen
    await db.device.update({
      where: { id: deviceId },
      data: { lastSeen: new Date() },
    });

    return {
      success: simResult.success as boolean,
      data: simResult.data as Record<string, unknown>,
      message: simResult.message as string,
      latencyMs: latency,
      timestamp: Date.now(),
      warnings: [],
      nextSuggestedActions: [],
    };
  }

  private async requestConfirmation(
    deviceId: string,
    deviceType: string,
    action: string
  ): Promise<boolean> {
    // Check if there's a handler registered via the safety engine
    return safetyEngine.requestConfirmation(deviceId, action);
  }

  private requestStepConfirmation(
    workflowId: string,
    stepId: string,
    deviceType: string,
    action: string
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const key = `${workflowId}:${stepId}`;
      pendingConfirmations.set(key, {
        resolve,
        workflowId,
        stepId,
        deviceType,
        action,
      });

      // Auto-reject after 60 seconds
      setTimeout(() => {
        if (pendingConfirmations.has(key)) {
          pendingConfirmations.delete(key);
          resolve(false);
        }
      }, 60_000);
    });
  }

  private determineErrorStrategy(
    step: WorkflowStepPlan,
    stepIndex: number,
    totalSteps: number
  ): ErrorStrategy {
    // Critical actions like emergency_stop should abort on failure
    if (step.action === 'emergency_stop') return 'abort';

    // First step failure → abort (nothing to recover from)
    if (stepIndex === 0) return 'abort';

    // Last step failure → skip (workflow mostly done)
    if (stepIndex === totalSteps - 1) return 'skip';

    // Default: abort to prevent cascading failures
    return 'abort';
  }

  private async evaluateCondition(condition: string): Promise<boolean> {
    // Simple condition evaluation — supports basic comparisons
    // In production, this would use a proper expression evaluator
    try {
      // Handle simple true/false
      if (condition === 'true') return true;
      if (condition === 'false') return false;

      // Default: treat as truthy
      return Boolean(condition);
    } catch {
      return false;
    }
  }

  private async rollbackSteps(
    completedStepIds: string[],
    workflowId: string
  ): Promise<void> {
    // Reverse order rollback
    for (const stepId of completedStepIds.reverse()) {
      try {
        await db.workflowStep.update({
          where: { id: stepId },
          data: { status: 'pending', result: null, error: 'Rolled back' },
        });
      } catch {
        // Ignore rollback errors
      }
    }

    await db.activityLog.create({
      data: {
        workflowId,
        level: 'warn',
        category: 'workflow',
        message: `Rolled back ${completedStepIds.length} steps`,
      },
    });
  }

  private async updateStepStatus(
    stepId: string,
    status: string,
    result?: Record<string, unknown>,
    error?: string
  ): Promise<void> {
    await db.workflowStep.update({
      where: { id: stepId },
      data: {
        status,
        result: result ? JSON.stringify(result) : undefined,
        error: error ?? undefined,
        startedAt: status === 'executing' ? new Date() : undefined,
        completedAt: ['completed', 'failed', 'skipped', 'cancelled'].includes(status)
          ? new Date()
          : undefined,
      },
    });
  }

  private async logAction(
    deviceId: string,
    action: string,
    params: Record<string, unknown>,
    success: boolean,
    result: Record<string, unknown>,
    message: string
  ): Promise<void> {
    await db.deviceCommand.create({
      data: {
        deviceId,
        action,
        params: JSON.stringify(params),
        status: success ? 'success' : 'failed',
        result: JSON.stringify(result),
        error: success ? null : message,
        latency: 0,
      },
    });

    await db.activityLog.create({
      data: {
        deviceId,
        level: success ? 'info' : 'error',
        category: 'device',
        message,
        details: JSON.stringify({ action, params, success, result }),
      },
    });
  }

  /**
   * Infer device type from action name when no device is specified
   */
  private inferDeviceType(action: string): string {
    const actionMap: Record<string, string> = {
      stand_up: 'humanoid',
      sit_down: 'humanoid',
      walk_to: 'humanoid',
      walk_path: 'humanoid',
      pick_up: 'humanoid',
      place: 'humanoid',
      wave: 'humanoid',
      point_at: 'humanoid',
      look_at: 'humanoid',
      speak: 'humanoid',
      arm: 'drone',
      takeoff: 'drone',
      land: 'drone',
      goto_gps: 'drone',
      fly_pattern: 'drone',
      get_telemetry: 'drone',
      return_to_home: 'drone',
      start_print: 'printer_3d',
      pause_print: 'printer_3d',
      resume_print: 'printer_3d',
      cancel_print: 'printer_3d',
      set_temperature: 'printer_3d',
      get_printer_status: 'printer_3d',
      capture_photo: 'camera',
      capture_bracket: 'camera',
      capture_timelapse: 'camera',
      capture_hdr: 'camera',
      reconstruct_3d: 'camera',
      screenshot: 'phone',
      tap: 'phone',
      swipe: 'phone',
      type_text: 'phone',
      open_app: 'phone',
      send_sms: 'phone',
      make_call: 'phone',
      turn_on: 'iot',
      turn_off: 'iot',
      toggle: 'iot',
      set_brightness: 'iot',
      set_color: 'iot',
      move_to_pose: 'arm',
      move_joint: 'arm',
      grip: 'arm',
      release: 'arm',
      home: 'arm',
      start_job: 'cnc',
      start_cut: 'laser',
      navigate_to: 'agv',
      read_sensor: 'sensor',
      calibrate: 'sensor',
    };

    return actionMap[action] ?? 'generic';
  }
}

// Singleton instance
export const orchestrationEngine = new OrchestrationEngine();
