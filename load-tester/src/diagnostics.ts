/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Statistical Percentile Calculator & Automated SRE Diagnostics Engine
 */

import type {
  DiagnosticFinding,
  InstanceDelta,
  LatencyStats,
  LoadTestRunState,
  TargetLogEntry,
} from "./types.js";

export function emptyLatencyStats(): LatencyStats {
  return { min: 0, avg: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
}

export function computeLatencyStats(latenciesMs: number[]): LatencyStats {
  if (latenciesMs.length === 0) {
    return emptyLatencyStats();
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const n = sorted.length;

  const percentile = (p: number): number => {
    const idx = p * (n - 1);
    const low = Math.floor(idx);
    const high = Math.ceil(idx);
    const lowVal = sorted[low] ?? 0;
    const highVal = sorted[high] ?? lowVal;
    if (low === high) return Math.round(lowVal);
    return Math.round(lowVal + (highVal - lowVal) * (idx - low));
  };

  const sum = sorted.reduce((acc, v) => acc + v, 0);

  return {
    min: Math.round(sorted[0] ?? 0),
    avg: Math.round(sum / n),
    p50: percentile(0.5),
    p90: percentile(0.9),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: Math.round(sorted[n - 1] ?? 0),
  };
}

/**
 * Computes Jain's Fairness Index (0..100%) across active instances that handled traffic.
 * Returns null if fewer than 2 online instances exist.
 */
export function computeBalanceScore(deltas: InstanceDelta[]): number | null {
  const onlineOrActive = deltas.filter((d) => d.health === "ONLINE" || d.deltaTotal > 0);
  if (onlineOrActive.length < 2) return null;

  const counts = onlineOrActive.map((d) => d.deltaTotal);
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum === 0) return null;

  const sumSq = counts.reduce((a, b) => a + b * b, 0);
  const jain = (sum * sum) / (onlineOrActive.length * sumSq);
  return Math.round(jain * 100);
}

/**
 * Produces actionable SRE diagnostic findings to help identify bottlenecks,
 * failover causes, load-balancing skew, context pressure, and saturation.
 */
export function analyzeLoadTestRun(
  state: Pick<
    LoadTestRunState,
    | "completedRequests"
    | "successfulRequests"
    | "failedRequests"
    | "timeoutCount"
    | "remoteFallbackCount"
    | "latency"
    | "balanceScore"
    | "config"
  >,
  instanceDeltas: InstanceDelta[],
  targetLogs: TargetLogEntry[]
): DiagnosticFinding[] {
  const findings: DiagnosticFinding[] = [];
  const total = state.completedRequests;

  if (total === 0) {
    return [
      {
        severity: "info",
        category: "Status",
        title: "No requests completed yet",
        detail: "Start a load test to generate performance metrics and automated diagnostics.",
        recommendation: "Configure target URL, concurrency, and request count, then click Start Load Test.",
      },
    ];
  }

  const errorRate = state.failedRequests / total;

  // 1. Remote Fallback Triggered
  if (state.remoteFallbackCount > 0) {
    findings.push({
      severity: "critical",
      category: "Availability",
      title: "Remote LLM Fallback Triggered",
      detail: `${state.remoteFallbackCount} of ${total} request(s) returned REMOTE_FALLBACK_DIRECTIVE because all local instances failed or went offline.`,
      recommendation:
        "Inspect the Target Connector Failover Logs below to identify why all local nodes became unreachable, and verify LM Studio / Ollama processes on each GPU host.",
    });
  }

  // 2. Error Rate
  if (errorRate >= 0.2) {
    findings.push({
      severity: "critical",
      category: "Reliability",
      title: `Critical Error Rate (${(errorRate * 100).toFixed(1)}%)`,
      detail: `${state.failedRequests} out of ${total} requests failed during the load test.`,
      recommendation:
        "Reduce concurrency, check instance health and network stability, and inspect the Error Breakdown table for the dominant failure signature.",
    });
  } else if (errorRate >= 0.05) {
    findings.push({
      severity: "warning",
      category: "Reliability",
      title: `Elevated Error Rate (${(errorRate * 100).toFixed(1)}%)`,
      detail: `${state.failedRequests} out of ${total} requests failed.`,
      recommendation:
        "Review the Error Breakdown and connector logs to determine whether transient timeouts or single-instance saturation caused the errors.",
    });
  }

  // 3. Timeouts / Saturation
  if (state.timeoutCount > 0) {
    const timeoutPct = ((state.timeoutCount / total) * 100).toFixed(1);
    findings.push({
      severity: state.timeoutCount / total >= 0.1 ? "critical" : "warning",
      category: "Saturation",
      title: `Request Timeouts Detected (${state.timeoutCount} / ${timeoutPct}%)`,
      detail: `${state.timeoutCount} requests exceeded the configured timeout (${state.config?.timeoutMs ?? 60000}ms).`,
      recommendation:
        "GPU inference queues are likely saturated. Lower concurrency, reduce max_tokens, increase LMSTUDIO_TIMEOUT_MS, or add another inference node to the pool.",
    });
  }

  // 4. Failover Events in Target Logs
  const failoverLogs = targetLogs.filter(
    (l) => l.event === "failover" || l.event === "circuit_open" || l.event === "all_offline"
  );
  if (failoverLogs.length > 0) {
    const affectedIds = Array.from(new Set(failoverLogs.map((l) => l.instanceId))).join(", ");
    findings.push({
      severity: failoverLogs.some((l) => l.event === "circuit_open" || l.event === "all_offline")
        ? "critical"
        : "warning",
      category: "Failover",
      title: `Connector Failover Events Observed (${failoverLogs.length})`,
      detail: `Failover or circuit-breaker events occurred on instance(s): ${affectedIds}.`,
      recommendation:
        "Check the Target Connector Logs panel for exact timestamps and error causes (OOM, connection refused, or timeout) on the affected nodes.",
    });
  }

  // 5. Load Balancing Skew
  const activeNodes = instanceDeltas.filter((d) => d.health === "ONLINE" || d.deltaTotal > 0);
  const totalDistributed = activeNodes.reduce((sum, d) => sum + d.deltaTotal, 0);
  if (activeNodes.length >= 2 && totalDistributed >= 4) {
    const dominant = [...activeNodes].sort((a, b) => b.sharePercent - a.sharePercent)[0];
    if (dominant && dominant.sharePercent >= 75) {
      findings.push({
        severity: "warning",
        category: "Load Balancing",
        title: `Load Distribution Skew (${dominant.instanceId}: ${dominant.sharePercent.toFixed(1)}%)`,
        detail: `Instance '${dominant.instanceId}' handled ${dominant.deltaTotal}/${totalDistributed} requests while ${activeNodes.length} instances were active (Fairness Score: ${state.balanceScore ?? "N/A"}%).`,
        recommendation:
          "If concurrency is 1, Least-Connections always picks the highest-priority / lowest-latency node. Increase concurrency >= number of instances or align instance priorities to verify parallel load distribution.",
      });
    }
  }

  // 6. Context Window Pressure
  for (const inst of instanceDeltas) {
    if (
      inst.contextUsedTokens !== undefined &&
      inst.contextMaxTokens !== undefined &&
      inst.contextMaxTokens > 0
    ) {
      const pct = (inst.contextUsedTokens / inst.contextMaxTokens) * 100;
      if (pct >= 80) {
        findings.push({
          severity: pct >= 95 ? "critical" : "warning",
          category: "Context Window",
          title: `High Context Utilization on ${inst.instanceId} (${pct.toFixed(1)}%)`,
          detail: `Instance '${inst.instanceId}' used ${inst.contextUsedTokens} / ${inst.contextMaxTokens} tokens.`,
          recommendation:
            "Increase context length (num_ctx / loaded_context_length) on the model server or shorten prompts / max_tokens to avoid truncation or KV-cache OOM.",
        });
      }
    }
  }

  // 7. Tail Latency Spikes
  if (state.latency.p50 > 0 && state.latency.p99 > state.latency.p50 * 3 && state.latency.p99 > 2000) {
    findings.push({
      severity: "warning",
      category: "Latency",
      title: `High Tail Latency (P99: ${state.latency.p99}ms vs P50: ${state.latency.p50}ms)`,
      detail: `P99 latency is ${(state.latency.p99 / state.latency.p50).toFixed(1)}x higher than median latency.`,
      recommendation:
        "Tail latency spikes typically indicate queuing on a slower GPU node or failover retries. Compare per-instance latencies in the Load-Balancing Distribution table.",
    });
  }

  // 8. Healthy summary if no issues found
  if (findings.length === 0) {
    const balanceNote =
      state.balanceScore !== null
        ? ` Load balancing fairness score: ${state.balanceScore}%.`
        : "";
    findings.push({
      severity: "info",
      category: "Healthy",
      title: "All Checks Passed — Healthy Performance",
      detail: `${state.successfulRequests}/${total} requests succeeded (P50: ${state.latency.p50}ms, P95: ${state.latency.p95}ms).${balanceNote}`,
      recommendation:
        "Pool handled the configured workload cleanly. You can increase concurrency or duration to find the maximum throughput ceiling.",
    });
  }

  return findings;
}
