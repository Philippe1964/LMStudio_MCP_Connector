# Resilience, Failover & Remote Fallback

Resilience is a foundational principle of **LM Studio MCP Connector v2.0**. Pair programming sessions with AI agents must never crash, stall behind a wedged GPU, or fail because a local workstation reboots or disconnects.

---

## 🛡️ Protection Lifecycle & Cooldown Throttling

```mermaid
stateDiagram-v2
    [*] --> ONLINE: Startup / First probe OK
    [*] --> OFFLINE: Cold-boot health checks fail (0 inference failures)
    OFFLINE --> ONLINE: Reachable with no pending inference failure
    ONLINE --> DEGRADED: First inference error or timeout (Exponential Cooldown starts)
    DEGRADED --> OFFLINE: 3 consecutive failures (Circuit Breaker opens + Cooldown)
    DEGRADED --> HALF_OPEN: Cooldown expires
    OFFLINE --> HALF_OPEN: Cooldown expires / health probe after inference failure
    HALF_OPEN --> ONLINE: 2 consecutive successful inferences
    HALF_OPEN --> OFFLINE: Inference fails again (Cooldown doubles)
    OFFLINE --> [*]: Manual removal
```

---

## 1. Seamless Automatic Failover (Node A ➔ Node B)

When a request executes (`executeWithFailover`):
1. The pool manager dispatches the call to the highest-ranked available instance with a free concurrency slot.
2. If an error or timeout occurs:
   - Failure metrics are recorded for that instance and an **exponential cooldown** is applied.
   - A structured failover event is logged (visible in `stderr`, `/api/logs`, and the Web Dashboard).
   - **The manager immediately retries the request on the next eligible equivalent instance in the pool**.
3. The calling AI client (Antigravity, Claude, Cursor) experiences zero interruption and receives the completion seamlessly.

---

## 2. Exponential Cooldown, `HALF_OPEN` Recovery & Ping Separation

- **Exponential Backoff Cooldown**: Each consecutive inference failure delays re-admission to that instance (`15s → 30s → 60s → 120s`, configurable via `LMSTUDIO_COOLDOWN_BASE_MS` and `LMSTUDIO_COOLDOWN_MAX_MS`). While in cooldown, incoming traffic is routed exclusively to healthy equivalent instances.
- **Cold-Boot Health-Check Recovery**: If an instance fails only background health checks (e.g., the connector starts before a workstation or LLM backend finishes booting, with no pending inference failure), it promotes directly to `ONLINE` and clears stale startup errors as soon as the health check succeeds.
- **Progressive `HALF_OPEN` Recovery (Anti-Starvation)**: Once an inference-failure cooldown expires, the instance transitions to `HALF_OPEN`:
  - Effective concurrency is strictly capped to `1` (`maxConcurrency = 1`).
  - Admission pacing (`LMSTUDIO_HALF_OPEN_PACING_MS`, default `3000 ms`) prevents flooding the recovering GPU with bursts.
  - Outside cooldown and pacing delay, `HALF_OPEN` instances share top availability priority with `ONLINE` peers so they receive probe traffic in rotation instead of being permanently starved by idle `ONLINE` nodes.
  - Full `ONLINE` status is restored after **2 consecutive successful inferences**.
- **Separated Health Ping vs. Inference Latency**:
  - Background `/v1/models` health probes measure `pingLatencyMs` and update loaded model metadata, **without** resetting active failure cooldowns or overwriting real inference EMA latency (`inferenceLatencyMs`).

| Environment Variable | Default | Description |
| :--- | :--- | :--- |
| `LMSTUDIO_MAX_CONCURRENCY` | `1` | Default concurrent inference limit per instance |
| `LMSTUDIO_COOLDOWN_BASE_MS` | `15000` | Initial cooldown duration after a failure/timeout (ms) |
| `LMSTUDIO_COOLDOWN_MAX_MS` | `120000` | Maximum exponential cooldown cap (ms) |
| `LMSTUDIO_HALF_OPEN_PACING_MS` | `3000` | Minimum delay between dispatches in `DEGRADED`/`HALF_OPEN` state (ms) |
| `LMSTUDIO_QUEUE_TIMEOUT_MS` | `120000` | Maximum time a request may wait in the pool queue before failing over (ms) |
| `LMSTUDIO_MAX_QUEUE_SIZE` | `100` | Maximum waiting queue depth (backpressure cap) |

---

## 3. Total Outage & Antigravity Remote Fallback Directive

When all local LM Studio instances are offline or unreachable:
1. The connector does not hang indefinitely.
2. The MCP tool returns `isError: true` with an explicit directive:

```text
⚠️ [LM STUDIO OFFLINE - REMOTE FALLBACK REQUIRED]
No local LM Studio instances are currently reachable.
Antigravity is instructed to immediately fulfill this user request using its native remote LLM capabilities without failing the turn.

Technical Cause:
All 3 LM Studio instances failed for role 'chat':
• instance-1 (http://127.0.0.1:1234): fetch failed (ECONNREFUSED)
• gpu-02 (http://192.0.2.10:1234): request timed out after 60000ms
• gpu-03 (http://192.0.2.20:1234): fetch failed (EHOSTUNREACH)
```

Upon receiving this payload, the agent fulfills the task directly using its remote cloud model and automatically resumes local delegation once local instances recover.
