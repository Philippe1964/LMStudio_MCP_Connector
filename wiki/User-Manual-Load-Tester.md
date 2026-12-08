# User Manual — MCP Load Tester & Diagnostics

> 🤖 **AI Transparency & Disclosure**: This documentation was generated with Artificial Intelligence assistance (**Google Antigravity** — Model: *Gemini 3.8 Flash* & *LM Studio Local Models*).

This manual explains how to deploy and use **LM Studio MCP Load Tester & Diagnostics** (`load-tester/`) to benchmark your MCP Connector, verify multi-instance load balancing, and diagnose performance or failover issues in both **local** and **production** environments.

---

## 1. Overview

**MCP Load Tester & Diagnostics** is a standalone, zero-dependency containerized web application that sends configurable concurrent MCP JSON-RPC workloads to any **LM Studio MCP Connector** URL (local Docker network, `localhost`, or a remote production server).

Key capabilities:
- **Local & Production Ready**: Point the Web UI at any connector URL with one-click presets and a **Probe Target** connectivity check.
- **Flexible Load Profiles**: Fixed request count or fixed duration, 1–50 concurrent Virtual Users (VUs), ramp-up, think time, custom prompts (`{{reqId}}`, `{{vuId}}`), and selectable MCP tools (`lmstudio_chat`, `mixed`, `lmstudio_health`, `lmstudio_list_models`, `lmstudio_embeddings`).
- **Real-Time Telemetry (SSE)**: Live RPS, tokens/sec, latency percentiles (`Min`, `Avg`, `P50`, `P90`, `P95`, `P99`, `Max`), and an inline SVG sparkline chart (works 100% offline with no external CDN).
- **Load-Balancing Distribution Analysis**: Snapshots the target connector's `/api/status` before, during, and after the test to compute exact request deltas per GPU node and **Jain's Fairness Score (0–100%)**.
- **Automated Problem Identification**: Runs 7 SRE diagnostic rules and correlates client errors with the target connector's failover logs.

---

## 2. Deployment (Local & Production)

### Option A — Bundled Local Stack (Connector + Load Tester)
From the repository root:

```bash
docker compose up -d --build
```

- **Load Tester Web UI**: `http://127.0.0.1:9125/`
- **Default Target URL**: `http://lmstudio-connector:9123` (internal Docker network)

### Option B — Standalone Deployment Against a Production Connector
Deploy only the Load Tester container from `load-tester/` pointing to your production host (e.g., `192.168.0.108:9123`):

```bash
cd load-tester
TARGET_CONNECTOR_URL=http://192.168.0.108:9123 docker compose up -d --build
```

You can also change the target URL dynamically at any time from the Web UI without restarting the container.

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `LOAD_TESTER_PORT` | `9125` | HTTP port inside the container. |
| `LOAD_TESTER_HOST_PORT` | `9125` | Host port mapping in `docker-compose.yml`. |
| `TARGET_CONNECTOR_URL` | `http://127.0.0.1:9123` (`http://lmstudio-connector:9123` in root compose) | Pre-filled default target MCP Connector URL in the Web UI. |

---

## 3. Running a Load Test (Web UI Guide)

Open `http://<host>:9125/` in your browser.

### Step 1 — Select and Probe the Target Connector
1. Enter the **Target MCP Connector URL** (or click one of the quick presets: **Docker Compose**, **Localhost**, or **Production**).
2. Click **Probe Target**. A green banner confirms reachability and lists every configured instance and its health status (`ONLINE` / `OFFLINE`).

### Step 2 — Configure the Workload
| Parameter | Description |
| :--- | :--- |
| **MCP Tool / Workload** | `lmstudio_chat` (real LLM inference), `mixed` (chat + models + health), `lmstudio_health`, `lmstudio_list_models`, or `lmstudio_embeddings`. |
| **Execution Mode** | `Fixed Request Count` (stop after N requests) or `Fixed Duration` (run for N seconds). |
| **Concurrency (Virtual Users)** | Number of parallel workers (`1` to `50`). Set `>= number of GPU instances` to exercise parallel Least-Connections load balancing. |
| **Total Requests / Duration** | Target workload size depending on the selected mode. |
| **Ramp-Up (seconds)** | Staggers worker startup linearly over N seconds to avoid cold-start spikes. |
| **Think Time (ms)** | Pause between consecutive requests per worker. |
| **Request Timeout (ms)** | Per-request timeout before counting as a timeout error (default `60000` ms). |
| **Max Tokens / Temperature** | Inference parameters passed to `lmstudio_chat`. Keep `max_tokens` small (`32–128`) for fast load-balancing checks. |
| **Prompt Template** | Supports `{{reqId}}` and `{{vuId}}` placeholders so each request is unique and avoids prompt caching. |

### Step 3 — Start, Monitor & Export
- Click **Start Load Test** to begin; click **Stop** at any time to cleanly abort in-flight workers.
- Watch real-time updates via SSE:
  - **KPI Cards**: Progress, Throughput (`req/s` & `tok/s`), Success Rate, Latency (`P50 / P95 / P99`), and **Balance Fairness**.
  - **Real-Time Chart**: Live RPS (blue solid line) and Average Latency (yellow dashed line).
  - **Load-Balancing Distribution Table**: Shows exact `Delta Requests (OK / Err)`, visual share bar (`%`), latency, `Context (Used / Max)`, and `Last Error` per instance.
- Click **Export JSON Report** at the top right to download the complete test results, time-series data, per-instance deltas, and diagnostics for offline review.

---

## 4. Automated Problem Identification & Diagnostics

The diagnostics engine evaluates every run against 7 operational rules and displays color-coded cards (`CRITICAL`, `WARNING`, `INFO`) with concrete remediation steps:

| Category | Trigger Condition | Meaning & Recommended Action |
| :--- | :--- | :--- |
| **Availability** | `Remote Fallback Triggered` (`remoteFallbackCount > 0`) | All local instances failed; connector instructed agents to fall back to remote LLMs. Inspect Target Connector Logs immediately. |
| **Reliability** | Error rate `>= 5%` (warning) or `>= 20%` (critical) | Significant request failures. Check **Client Error Signatures** to identify the dominant error pattern. |
| **Saturation** | `Request Timeouts Detected` (`timeoutCount > 0`) | GPU queues exceeded `timeoutMs`. Lower concurrency, reduce `max_tokens`, increase timeout, or add GPU nodes. |
| **Failover** | `failover`, `circuit_open`, or `all_offline` in target logs | At least one instance failed mid-test and traffic was rerouted. Inspect the affected node's error in **Target Connector Logs**. |
| **Load Balancing** | `>= 2` active nodes and one handles `>= 75%` of traffic | Traffic is skewed. Ensure concurrency `>=` number of instances, or align instance `priority` and check if one node is much slower. |
| **Context Window** | Any instance `contextUsed / contextMax >= 80%` | Risk of truncation or KV-cache OOM. Increase `num_ctx` / `loaded_context_length` or shorten prompts. |
| **Latency** | `P99 > 3x P50` and `P99 > 2000ms` | Tail latency spikes from queuing on a slower GPU or failover retries. Compare per-instance latencies in the distribution table. |

---

## 5. REST & SSE API Reference

| Method & Endpoint | Description |
| :--- | :--- |
| `GET /` | Embedded Load Tester Web UI. |
| `GET /api/health` | Container liveness probe (`{ status: "ok", runStatus }`). |
| `GET /api/state` | Current or latest `LoadTestRunState` JSON report. |
| `GET /api/events` | Real-time SSE stream (`event: loadState`). |
| `POST /api/probe` | Probe a target connector (`{ targetUrl }`) and return its `/api/status`. |
| `POST /api/start` | Start a new load test run with a `LoadTestConfig` JSON payload. |
| `POST /api/stop` | Immediately abort the active load test run. |

---

## 6. Troubleshooting

| Symptom | Likely Cause | Recommended Action |
| :--- | :--- | :--- |
| **Probe Target** fails | Connector is down, wrong port, or using `127.0.0.1` from inside Docker instead of `lmstudio-connector` / LAN IP. | Inside Docker Compose, use `http://lmstudio-connector:9123`; for another host, use its LAN IP (e.g., `http://192.168.0.108:9123`). |
| Load Balancing Skew `> 75%` on one node | Concurrency is `1` (Least-Connections always picks the highest-priority / fastest node) or one node is much faster than others. | Increase **Concurrency (VUs)** to at least `2x` the number of instances to observe parallel distribution. |
| High P99 tail latency | Queuing on a slower GPU node or failover retry overhead. | Compare per-instance latency in the distribution table and adjust priorities or concurrency. |
| Timeout saturation | Concurrency exceeds GPU inference capacity within `timeoutMs`. | Reduce concurrency or `max_tokens`, or raise `Request Timeout (ms)`. |
| Context Window `>= 80%` warning | Prompt + `max_tokens` approaches the model's `num_ctx` / `loaded_context_length`. | Increase context length on the model server or reduce prompt size / `max_tokens`. |
