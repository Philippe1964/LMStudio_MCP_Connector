/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Concurrent MCP Load Testing Engine with Target Pool Telemetry & Diagnostics
 */

import { EventEmitter } from "node:events";
import {
  analyzeLoadTestRun,
  computeBalanceScore,
  computeLatencyStats,
  emptyLatencyStats,
} from "./diagnostics.js";
import type {
  ErrorBreakdownItem,
  InstanceDelta,
  LoadTestConfig,
  LoadTestRunState,
  TargetLogEntry,
  TargetPoolSnapshot,
  TimeSeriesPoint,
  WorkloadTool,
} from "./types.js";

const MIXED_TOOLS: WorkloadTool[] = [
  "lmstudio_chat",
  "lmstudio_chat",
  "lmstudio_list_models",
  "lmstudio_health",
];

function normalizeErrorSignature(msg: string): string {
  return msg
    .replace(/\b\d+ms\b/g, "<N>ms")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "<HOST>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function extractTokensFromText(text: string): number {
  const match = text.match(/=\s*(\d+)\s+total\b/i);
  if (match && match[1]) {
    const parsed = parseInt(match[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export class LoadEngine extends EventEmitter {
  private state: LoadTestRunState = this.createIdleState();
  private abortController: AbortController | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  private latencies: number[] = [];
  private errorMap = new Map<string, { count: number; sample: string }>();
  private baselineSnapshot: TargetPoolSnapshot | null = null;
  private latestSnapshot: TargetPoolSnapshot | null = null;
  private startTimestampMs = 0;
  private lastTickCompleted = 0;
  private lastTickErrors = 0;
  private lastTickLatencies: number[] = [];
  private nextRequestSeq = 0;

  private createIdleState(): LoadTestRunState {
    return {
      runId: null,
      status: "idle",
      config: null,
      startedAt: null,
      finishedAt: null,
      elapsedMs: 0,
      activeVus: 0,
      completedRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      timeoutCount: 0,
      remoteFallbackCount: 0,
      totalTokensGenerated: 0,
      rps: 0,
      tokensPerSec: 0,
      latency: emptyLatencyStats(),
      balanceScore: null,
      instanceDeltas: [],
      errorBreakdown: [],
      targetLogsDuringRun: [],
      diagnostics: analyzeLoadTestRun(
        {
          completedRequests: 0,
          successfulRequests: 0,
          failedRequests: 0,
          timeoutCount: 0,
          remoteFallbackCount: 0,
          latency: emptyLatencyStats(),
          balanceScore: null,
          config: null,
        },
        [],
        []
      ),
      timeSeries: [],
    };
  }

  public getState(): LoadTestRunState {
    return {
      ...this.state,
      latency: { ...this.state.latency },
      instanceDeltas: this.state.instanceDeltas.map((d) => ({ ...d })),
      errorBreakdown: this.state.errorBreakdown.map((e) => ({ ...e })),
      targetLogsDuringRun: this.state.targetLogsDuringRun.map((l) => ({ ...l })),
      diagnostics: this.state.diagnostics.map((d) => ({ ...d })),
      timeSeries: this.state.timeSeries.map((p) => ({ ...p })),
    };
  }

  public async probeTarget(targetUrl: string): Promise<{
    reachable: boolean;
    status?: TargetPoolSnapshot | undefined;
    error?: string | undefined;
  }> {
    const cleanUrl = targetUrl.replace(/\/+$/, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${cleanUrl}/api/status`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) {
        return { reachable: false, error: `HTTP ${res.status} (${res.statusText})` };
      }
      const snapshot = (await res.json()) as TargetPoolSnapshot;
      return { reachable: true, status: snapshot };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { reachable: false, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  public async start(rawConfig: LoadTestConfig): Promise<LoadTestRunState> {
    if (this.state.status === "running") {
      throw new Error("A load test is already running. Stop it before starting a new one.");
    }

    const config: LoadTestConfig = {
      ...rawConfig,
      targetUrl: rawConfig.targetUrl.trim().replace(/\/+$/, ""),
      concurrency: Math.max(1, Math.min(50, Math.floor(rawConfig.concurrency || 1))),
      totalRequests: Math.max(1, Math.min(10000, Math.floor(rawConfig.totalRequests || 10))),
      durationSeconds: Math.max(1, Math.min(3600, Math.floor(rawConfig.durationSeconds || 30))),
      rampUpSeconds: Math.max(0, Math.min(300, Math.floor(rawConfig.rampUpSeconds || 0))),
      thinkTimeMs: Math.max(0, Math.min(30000, Math.floor(rawConfig.thinkTimeMs || 0))),
      timeoutMs: Math.max(1000, Math.min(300000, Math.floor(rawConfig.timeoutMs || 60000))),
      maxTokens: Math.max(1, Math.min(8192, Math.floor(rawConfig.maxTokens || 64))),
      temperature:
        typeof rawConfig.temperature === "number" && Number.isFinite(rawConfig.temperature)
          ? Math.max(0, Math.min(2, rawConfig.temperature))
          : 0.2,
    };

    this.latencies = [];
    this.errorMap.clear();
    this.lastTickCompleted = 0;
    this.lastTickErrors = 0;
    this.lastTickLatencies = [];
    this.nextRequestSeq = 0;
    this.startTimestampMs = Date.now();
    this.abortController = new AbortController();

    // Capture baseline pool snapshot before load begins
    const baselineProbe = await this.probeTarget(config.targetUrl);
    this.baselineSnapshot = baselineProbe.reachable ? (baselineProbe.status ?? null) : null;
    this.latestSnapshot = this.baselineSnapshot;

    this.state = {
      ...this.createIdleState(),
      runId: `run-${Date.now()}`,
      status: "running",
      config,
      startedAt: new Date(this.startTimestampMs).toISOString(),
    };

    this.refreshDerivedMetrics();
    this.emitUpdate();

    // Launch background execution without blocking HTTP response
    void this.executeRun(config, this.abortController.signal);
    return this.getState();
  }

  public stop(): LoadTestRunState {
    if (this.state.status === "running" && this.abortController) {
      this.abortController.abort();
    }
    return this.getState();
  }

  private async executeRun(config: LoadTestConfig, signal: AbortSignal): Promise<void> {
    const endTimeMs =
      config.mode === "duration" ? this.startTimestampMs + config.durationSeconds * 1000 : Infinity;

    // Periodic 1-second telemetry & target pool polling
    this.pollTimer = setInterval(() => {
      void this.sampleTick(config.targetUrl);
    }, 1000);

    try {
      const workers: Array<Promise<void>> = [];
      for (let vu = 0; vu < config.concurrency; vu++) {
        const rampDelayMs =
          config.rampUpSeconds > 0 && config.concurrency > 1
            ? Math.floor((vu / (config.concurrency - 1)) * config.rampUpSeconds * 1000)
            : 0;
        workers.push(this.runWorker(vu + 1, rampDelayMs, config, endTimeMs, signal));
      }

      await Promise.all(workers);

      // Final snapshot poll after all workers finish
      const finalProbe = await this.probeTarget(config.targetUrl);
      if (finalProbe.reachable && finalProbe.status) {
        this.latestSnapshot = finalProbe.status;
      }

      this.state.status = signal.aborted ? "stopped" : "completed";
      this.state.finishedAt = new Date().toISOString();
      this.state.activeVus = 0;
      this.refreshDerivedMetrics();
      this.emitUpdate();
    } catch (err: unknown) {
      this.state.status = "failed";
      this.state.finishedAt = new Date().toISOString();
      this.state.activeVus = 0;
      this.state.fatalError = err instanceof Error ? err.message : String(err);
      this.refreshDerivedMetrics();
      this.emitUpdate();
    } finally {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      this.abortController = null;
    }
  }

  private async sleep(ms: number, signal: AbortSignal): Promise<void> {
    if (ms <= 0 || signal.aborted) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  private async runWorker(
    vuId: number,
    rampDelayMs: number,
    config: LoadTestConfig,
    endTimeMs: number,
    signal: AbortSignal
  ): Promise<void> {
    if (rampDelayMs > 0) {
      await this.sleep(rampDelayMs, signal);
    }
    if (signal.aborted) return;

    this.state.activeVus++;
    try {
      while (!signal.aborted) {
        if (config.mode === "duration" && Date.now() >= endTimeMs) {
          break;
        }
        if (config.mode === "requests" && this.nextRequestSeq >= config.totalRequests) {
          break;
        }

        const reqNum = ++this.nextRequestSeq;
        if (config.mode === "requests" && reqNum > config.totalRequests) {
          break;
        }

        await this.executeSingleRequest(vuId, reqNum, config, signal);

        if (config.thinkTimeMs > 0 && !signal.aborted) {
          await this.sleep(config.thinkTimeMs, signal);
        }
      }
    } finally {
      this.state.activeVus = Math.max(0, this.state.activeVus - 1);
    }
  }

  private buildRpcPayload(reqNum: number, vuId: number, config: LoadTestConfig): {
    toolName: string;
    args: Record<string, unknown>;
  } {
    const selectedTool: WorkloadTool =
      config.tool === "mixed"
        ? (MIXED_TOOLS[(reqNum - 1) % MIXED_TOOLS.length] ?? "lmstudio_chat")
        : config.tool;

    const prompt = config.promptTemplate
      .replace(/\{\{reqId\}\}/g, String(reqNum))
      .replace(/\{\{vuId\}\}/g, String(vuId));

    switch (selectedTool) {
      case "lmstudio_chat": {
        const args: Record<string, unknown> = {
          prompt,
          max_tokens: config.maxTokens,
          temperature: config.temperature,
        };
        if (config.model && config.model.trim().length > 0) {
          args["model"] = config.model.trim();
        }
        return { toolName: "lmstudio_chat", args };
      }
      case "lmstudio_embeddings": {
        const args: Record<string, unknown> = { input: prompt };
        if (config.model && config.model.trim().length > 0) {
          args["model"] = config.model.trim();
        }
        return { toolName: "lmstudio_embeddings", args };
      }
      case "lmstudio_list_models":
        return { toolName: "lmstudio_list_models", args: {} };
      case "lmstudio_health":
      default:
        return { toolName: "lmstudio_health", args: {} };
    }
  }

  private recordError(message: string): void {
    const sig = normalizeErrorSignature(message);
    const existing = this.errorMap.get(sig);
    if (existing) {
      existing.count++;
    } else {
      this.errorMap.set(sig, { count: 1, sample: message.slice(0, 300) });
    }
  }

  private async executeSingleRequest(
    vuId: number,
    reqNum: number,
    config: LoadTestConfig,
    runSignal: AbortSignal
  ): Promise<void> {
    const { toolName, args } = this.buildRpcPayload(reqNum, vuId, config);
    const reqController = new AbortController();
    const timeoutId = setTimeout(() => reqController.abort(new Error("Request timeout")), config.timeoutMs);

    const onRunAbort = () => reqController.abort(new Error("Run aborted"));
    runSignal.addEventListener("abort", onRunAbort, { once: true });

    const startMs = Date.now();
    try {
      const res = await fetch(`${config.targetUrl}/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: `load-${reqNum}`,
          method: "tools/call",
          params: {
            name: toolName,
            arguments: args,
          },
        }),
        signal: reqController.signal,
      });

      const elapsed = Date.now() - startMs;
      this.latencies.push(elapsed);
      this.lastTickLatencies.push(elapsed);
      this.state.completedRequests++;

      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        this.state.failedRequests++;
        this.recordError(`HTTP ${res.status} (${res.statusText}): ${bodyText}`);
        return;
      }

      const json = (await res.json()) as {
        error?: { message?: string };
        result?: { isError?: boolean; content?: Array<{ text?: string }> };
      };

      if (json.error) {
        this.state.failedRequests++;
        this.recordError(`JSON-RPC Error: ${json.error.message || "Unknown RPC error"}`);
        return;
      }

      const text = json.result?.content?.[0]?.text || "";
      if (text.includes("LM STUDIO OFFLINE - REMOTE FALLBACK REQUIRED")) {
        this.state.remoteFallbackCount++;
      }

      if (json.result?.isError) {
        this.state.failedRequests++;
        const firstLine = text.split("\n").find((l) => l.trim().length > 0) || "MCP tool returned isError";
        this.recordError(firstLine);
        return;
      }

      this.state.successfulRequests++;
      const tokens = extractTokensFromText(text);
      if (tokens > 0) {
        this.state.totalTokensGenerated += tokens;
      }
    } catch (err: unknown) {
      if (runSignal.aborted) {
        // User stopped the test; do not count aborted in-flight request as a target error
        return;
      }
      const elapsed = Date.now() - startMs;
      this.latencies.push(elapsed);
      this.lastTickLatencies.push(elapsed);
      this.state.completedRequests++;
      this.state.failedRequests++;

      const msg = err instanceof Error ? err.message : String(err);
      if (
        (err instanceof Error && err.name === "AbortError") ||
        msg.toLowerCase().includes("timeout") ||
        msg.toLowerCase().includes("aborted")
      ) {
        this.state.timeoutCount++;
        this.recordError(`Timeout after ${config.timeoutMs}ms`);
      } else {
        this.recordError(msg);
      }
    } finally {
      clearTimeout(timeoutId);
      runSignal.removeEventListener("abort", onRunAbort);
    }
  }

  private async sampleTick(targetUrl: string): Promise<void> {
    if (this.state.status !== "running") return;

    const probe = await this.probeTarget(targetUrl);
    if (probe.reachable && probe.status) {
      this.latestSnapshot = probe.status;
    }

    const elapsedSec = Math.max(1, Math.round((Date.now() - this.startTimestampMs) / 1000));
    const deltaCompleted = this.state.completedRequests - this.lastTickCompleted;
    const deltaErrors = this.state.failedRequests - this.lastTickErrors;
    const tickAvgLatency =
      this.lastTickLatencies.length > 0
        ? Math.round(
            this.lastTickLatencies.reduce((a, b) => a + b, 0) / this.lastTickLatencies.length
          )
        : 0;

    this.lastTickCompleted = this.state.completedRequests;
    this.lastTickErrors = this.state.failedRequests;
    this.lastTickLatencies = [];

    const point: TimeSeriesPoint = {
      elapsedSec,
      rps: deltaCompleted,
      avgLatencyMs: tickAvgLatency,
      errorCount: deltaErrors,
      activeVus: this.state.activeVus,
    };
    this.state.timeSeries.push(point);
    if (this.state.timeSeries.length > 180) {
      this.state.timeSeries.shift();
    }

    this.refreshDerivedMetrics();
    this.emitUpdate();
  }

  private computeInstanceDeltas(): InstanceDelta[] {
    if (!this.latestSnapshot) return [];

    const baselineMap = new Map<string, { ok: number; err: number }>();
    if (this.baselineSnapshot) {
      for (const inst of this.baselineSnapshot.instances) {
        baselineMap.set(inst.config.id, {
          ok: inst.metrics.totalRequests,
          err: inst.metrics.failedRequests,
        });
      }
    }

    const rawDeltas = this.latestSnapshot.instances.map((inst) => {
      const base = baselineMap.get(inst.config.id) ?? { ok: 0, err: 0 };
      const deltaSuccess = Math.max(0, inst.metrics.totalRequests - base.ok);
      const deltaErrors = Math.max(0, inst.metrics.failedRequests - base.err);
      return {
        instanceId: inst.config.id,
        instanceName: inst.config.name || inst.config.id,
        url: inst.config.url,
        health: inst.health,
        deltaSuccess,
        deltaErrors,
        deltaTotal: deltaSuccess + deltaErrors,
        sharePercent: 0,
        latencyMs: inst.metrics.latencyMs,
        contextUsedTokens: inst.metrics.contextUsedTokens,
        contextMaxTokens: inst.metrics.contextMaxTokens,
        lastError: inst.metrics.lastError,
      };
    });

    const totalAcrossPool = rawDeltas.reduce((sum, d) => sum + d.deltaTotal, 0);
    for (const d of rawDeltas) {
      d.sharePercent =
        totalAcrossPool > 0 ? Math.round((d.deltaTotal / totalAcrossPool) * 1000) / 10 : 0;
    }

    return rawDeltas;
  }

  private extractTargetLogsDuringRun(): TargetLogEntry[] {
    const logs = this.latestSnapshot?.recentLogs ?? [];
    if (!this.startTimestampMs) return logs;
    // Keep logs from 2 seconds before test start onward
    const cutoff = this.startTimestampMs - 2000;
    return logs.filter((l) => {
      const ts = Date.parse(l.timestamp);
      return Number.isNaN(ts) || ts >= cutoff;
    });
  }

  private refreshDerivedMetrics(): void {
    const elapsedMs = this.startTimestampMs > 0 ? Math.max(1, Date.now() - this.startTimestampMs) : 0;
    this.state.elapsedMs = elapsedMs;
    this.state.rps =
      elapsedMs > 0 ? Math.round((this.state.completedRequests / (elapsedMs / 1000)) * 100) / 100 : 0;
    this.state.tokensPerSec =
      elapsedMs > 0
        ? Math.round((this.state.totalTokensGenerated / (elapsedMs / 1000)) * 10) / 10
        : 0;
    this.state.latency = computeLatencyStats(this.latencies);
    this.state.instanceDeltas = this.computeInstanceDeltas();
    this.state.balanceScore = computeBalanceScore(this.state.instanceDeltas);

    const breakdown: ErrorBreakdownItem[] = Array.from(this.errorMap.entries())
      .map(([signature, data]) => ({ signature, count: data.count, sample: data.sample }))
      .sort((a, b) => b.count - a.count);
    this.state.errorBreakdown = breakdown;

    this.state.targetLogsDuringRun = this.extractTargetLogsDuringRun();
    this.state.diagnostics = analyzeLoadTestRun(
      this.state,
      this.state.instanceDeltas,
      this.state.targetLogsDuringRun
    );
  }

  private emitUpdate(): void {
    this.emit("update", this.getState());
  }
}
