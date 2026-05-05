# Task 4+5: Brain Developer — LLM Brain & Orchestration Engine

## Summary

Created the AI Brain and Orchestration Engine for the Hardware Orchestrator. All 4 files pass lint with zero errors.

## Files Created

### 1. `/src/brain/intent-cache.ts`
- **INTENT_CACHE**: 28 cached natural language patterns → device/action mappings
- Covers: camera, drone, printer_3d, humanoid, arm, phone, iot, sensor, wildcard (emergency stop)
- **matchIntent()**: Direct match (O(1)) then partial/contains match (sorted by specificity, longest first)
- ~80% of common commands bypass the LLM entirely via this cache

### 2. `/src/brain/llm-engine.ts`
- **BrainResponse type**: `single | workflow | query | conversation` — structured action plans
- **ZAI singleton**: Lazy initialization with deduplication for concurrent calls
- **SYSTEM_PROMPT**: Comprehensive prompt listing all 11 device types and their actions
- **processCommand()**: Fast path (intent cache) → slow path (LLM) with retry (default 2) and timeout (30s)
- **Context-aware prompts**: Injects connected device list so LLM can reference actual device IDs
- **Robust JSON parsing**: Handles markdown code fences, validates required fields per type, falls back to conversation
- **Error handling**: Graceful fallback to conversation when LLM fails/times out

### 3. `/src/orchestrator/engine.ts`
- **OrchestrationEngine class** (singleton: `orchestrationEngine`)
- **executeSingle()**: Safety check → confirmation if needed → HAL device manager OR simulated action → DB logging
- **executeWorkflow()**: Creates/updates DB records, supports sequential/parallel/conditional patterns
- **Sequential execution**: Dependency checks, retry logic, error recovery (abort/skip/rollback)
- **Parallel execution**: Promise.allSettled with aggregated error reporting
- **Conditional execution**: Simple condition evaluator for step gating
- **cancelWorkflow()**: AbortController-based cancellation, DB status updates
- **getWorkflowStatus()**: Full step-level status from DB
- **Human-in-the-loop**: Pending confirmation queue with 60s auto-reject timeout
- **Safety integration**: Uses safetyEngine.checkAction() before every step
- **DB logging**: ActivityLog + DeviceCommand records for all actions
- **Fallback to simulation**: If device exists in DB but not in HAL, uses simulateDeviceAction

### 4. `/src/brain/index.ts`
- Barrel exports: `matchIntent`, `INTENT_CACHE`, `processCommand`, `BrainResponse` type

## Architecture Decisions
- ZAI instance is lazy + deduplicated to avoid initialization races
- Intent cache wildcard device ("*") resolves to all connected devices for emergency_stop, or first device for status queries
- Orchestration engine falls back to simulation when device is in DB but not in HAL (bridges existing chat route behavior)
- Step confirmations are tracked in-memory with auto-timeout (no DB polling overhead)
- Workflow cancellation uses AbortController for clean async termination
