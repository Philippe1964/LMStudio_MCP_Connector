/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Type Definitions for MCP Load Testing Application
 */

export type WorkloadTool =
  | "lmstudio_chat"
  | "lmstudio_health"
  | "lmstudio_list_models"
  | "lmstudio_embeddings"
  | "mixed";

export type LoadMode = "requests" | "duration";
export type RunStatus = "idle" | "running" | "completed" | "stopped" | "failed";

export interface LoadTestConfig {
  targetUrl: string;
  tool: WorkloadTool;
  mode: LoadMode;
  concurrency: number;
  totalRequests: number;
  durationSeconds: number;
  rampUpSeconds: number;
  thinkTimeMs: number;
  timeoutMs: number;
  promptTemplate: string;
  maxTokens: number;
  temperature: number;
  model?: string | undefined;
}

export interface LatencyStats {
  min: number;
  avg: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

export interface TargetInstanceSnapshot {
  config: {
    id: string;
    name?: string | undefined;
    url: string;
    roles: string[];
    priority?: number | undefined;
    persisted?: boolean | undefined;
  };
  health: string;
  metrics: {
    totalRequests: number;
    failedRequests: number;
    inFlightRequests: number;
    latencyMs: number;
    loadedModels: string[];
    contextUsedTokens?: number | undefined;
    contextMaxTokens?: number | undefined;
    lastError?: string | undefined;
  };
}

export interface TargetLogEntry {
  id: string;
  timestamp: string;
  level: string;
  event: string;
  instanceId: string;
  instanceName?: string | undefined;
  url: string;
  role?: string | undefined;
  message: string;
  latencyMs?: number | undefined;
  failoverToInstanceId?: string | undefined;
}

export interface TargetPoolSnapshot {
  instances: TargetInstanceSnapshot[];
  activeCount: number;
  totalCount: number;
  allOffline: boolean;
  recentLogs?: TargetLogEntry[] | undefined;
}

export interface InstanceDelta {
  instanceId: string;
  instanceName: string;
  url: string;
  health: string;
  deltaSuccess: number;
  deltaErrors: number;
  deltaTotal: number;
  sharePercent: number;
  latencyMs: number;
  contextUsedTokens?: number | undefined;
  contextMaxTokens?: number | undefined;
  lastError?: string | undefined;
}

export interface ErrorBreakdownItem {
  signature: string;
  count: number;
  sample: string;
}

export interface DiagnosticFinding {
  severity: "critical" | "warning" | "info";
  category: string;
  title: string;
  detail: string;
  recommendation: string;
}

export interface TimeSeriesPoint {
  elapsedSec: number;
  rps: number;
  avgLatencyMs: number;
  errorCount: number;
  activeVus: number;
}

export interface LoadTestRunState {
  runId: string | null;
  status: RunStatus;
  config: LoadTestConfig | null;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedMs: number;
  activeVus: number;
  completedRequests: number;
  successfulRequests: number;
  failedRequests: number;
  timeoutCount: number;
  remoteFallbackCount: number;
  totalTokensGenerated: number;
  rps: number;
  tokensPerSec: number;
  latency: LatencyStats;
  balanceScore: number | null;
  instanceDeltas: InstanceDelta[];
  errorBreakdown: ErrorBreakdownItem[];
  targetLogsDuringRun: TargetLogEntry[];
  diagnostics: DiagnosticFinding[];
  timeSeries: TimeSeriesPoint[];
  fatalError?: string | undefined;
}
