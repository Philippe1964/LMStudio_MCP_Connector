# User Manual — LM Studio MCP Connector

> 🤖 **AI Transparency & Disclosure**: This documentation was generated with Artificial Intelligence assistance (**Google Antigravity** — Model: *Gemini 3.8 Flash* & *LM Studio Local Models*).

This manual explains how to deploy, configure, monitor, and operate **LM Studio MCP Connector** in local or production environments (Docker or standalone Node.js).

---

## 1. Overview

**LM Studio MCP Connector** acts as a resilient, multi-instance Model Context Protocol (MCP) gateway between AI coding agents (Antigravity, Claude Desktop, Cursor, Gemini) and your local or LAN inference servers (**LM Studio** and **Ollama** OpenAI-compatible endpoints).

Key capabilities:
- **Multi-Instance Load Balancing**: Least-Connections routing with priority and latency tie-breaking across all healthy nodes.
- **Automatic Failover & Circuit Breaker**: Transparently retries requests on the next healthy instance when a node fails, and emits a Remote LLM Fallback directive if all local nodes are down.
- **Context Window Monitoring (`used / max`)**: Auto-detects each node's active context window and tracks token consumption per request.
- **Failover & Error Logs**: Real-time diagnostic ring buffer visible in the Web GUI and via REST API.
- **Reboot-Safe Instance Persistence**: Save dynamically added instances to disk so they automatically reload after a container or host reboot.

---

## 2. Quick Start with Docker

### Start the Connector (with Persistent Storage)
From the repository root:

```bash
docker compose up -d --build lmstudio-connector
```

- **Web Dashboard**: `http://127.0.0.1:9123/`
- **MCP HTTP JSON-RPC Endpoint**: `http://127.0.0.1:9123/mcp`
- **Persisted Configuration Volume**: mounted at `/data/instances.json` inside the container (`lmstudio_connector_data`).

### Key Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `LMSTUDIO_DAEMON` | `true` (Docker) | Starts the persistent HTTP + SSE daemon and Web GUI. |
| `LMSTUDIO_DAEMON_PORT` | `9123` | Port exposed inside the container. |
| `LMSTUDIO_HOST_PORT` | `9123` | Host port mapping in `docker-compose.yml`. |
| `LMSTUDIO_INSTANCES` | *(optional)* | Initial comma-separated URLs or JSON array of instances. |
| `LMSTUDIO_PERSIST_FILE` | `~/.lmstudio-mcp-connector/instances.json` (`/data/instances.json` in Docker) | Path to the JSON file storing persisted instances. |
| `LMSTUDIO_TIMEOUT_MS` | `60000` | HTTP request timeout per inference call (ms). |

---

## 3. Web GUI Dashboard Guide

Open `http://<host>:9123/` in any browser. The dashboard updates automatically in real time over Server-Sent Events (`/api/events`).

### A. Global Health & KPI Cards
- **Active Instances**: Ratio of `ONLINE` instances over total configured instances.
- **In-Flight Requests**: Number of concurrent requests currently executing across the pool.
- **Processed Requests (OK)** & **Failovers / Errors**: Cumulative counters since daemon startup.
- **Remote Fallback Banner**: Appears automatically in red if every configured instance is `OFFLINE`.

### B. Instance Cards & Context Size (`used / max`)
Each configured instance displays:
- **Status Badge** (`ONLINE`, `DEGRADED`, `OFFLINE`) and **`PERSISTED` Badge** (if saved to disk).
- **Context (used / max)** bar:
  - **`max`** is auto-detected during health checks via:
    1. OpenAI `/v1/models` metadata (`context_length` / `max_context_length`),
    2. LM Studio native API `/api/v0/models` (`loaded_context_length` or `max_context_length`),
    3. Ollama `/api/ps` (`context_length`) and `/api/show` (`num_ctx` / `*.context_length`),
    4. Optional manual override (`Max Context Tokens`) set when adding the instance.
  - **`used`** updates automatically from `usage.total_tokens` after each `lmstudio_chat` or `lmstudio_embeddings` call.
  - Color indicator: blue (< 70%), yellow (70–90%), red (>= 90%).
- **Last Error Box**: Displayed directly inside the card whenever the instance is degraded or failed its last check.
- **Quick Actions**: `Test` (immediate health & context probe) and `Delete` (removes from pool and deletes from `instances.json` if persisted).

### C. Failover & Error Logs Panel
Located directly beneath the instance grid, this panel streams live events (`failover`, `request_failed`, `circuit_open`, `all_offline`, `health_check_failed`, `recovered`) with timestamps, latency, failover target (`source → destination`), and exact error messages.
- Click **Clear Logs** to reset the in-memory ring buffer (`DELETE /api/logs`).
- Query programmatically via `GET /api/logs?limit=50`.

### D. Adding & Persisting a New Instance
Use the **Add a New Instance** form at the bottom of the dashboard:
1. **Unique ID**: Short identifier (e.g., `pcrtx3070`, `pcgtx1050`).
2. **Display Name**: Optional human-readable label.
3. **Endpoint URL**: Base URL of LM Studio (`http://<ip>:1234`) or Ollama (`http://<ip>:11434`).
4. **Dedicated Role**: `All Roles`, `Chat / Code Only`, or `Embeddings Only`.
5. **Max Context Tokens (optional)**: Leave blank for automatic detection, or specify an explicit integer override.
6. **Persist across restarts**: Keep checked (`persist: true`) so the instance is atomically written to `LMSTUDIO_PERSIST_FILE` and automatically reloaded after any container or host reboot. Uncheck for a temporary/ephemeral test node.

---

## 4. MCP Tools Reference

| Tool Name | Purpose |
| :--- | :--- |
| `lmstudio_chat` | Send chat completions with automatic failover and context usage tracking. |
| `lmstudio_list_models` | List loaded models across all configured instances. |
| `lmstudio_embeddings` | Generate vector embeddings on instances supporting `embeddings` or `all`. |
| `lmstudio_health` | Run an immediate health check across all nodes (returns status, latency, `Context: used / max tokens`, persistence flag, and last error). |
| `lmstudio_pool_status` | Return the full JSON pool report including per-instance metrics and `recentLogs`. |

---

## 5. REST API Reference

| Method & Endpoint | Description |
| :--- | :--- |
| `GET /` | Embedded Web GUI Dashboard. |
| `GET /api/status` | Full JSON pool status report (`instances`, `activeCount`, `totalCount`, `allOffline`, `recentLogs`). |
| `GET /api/events` | Real-time SSE stream (`event: poolState`). |
| `GET /api/logs?limit=50` | Retrieve recent failover and error logs (max 100). |
| `DELETE /api/logs` | Clear the in-memory failover/error log buffer. |
| `POST /api/healthcheck` | Trigger an immediate health check on all instances. |
| `POST /api/instances` | Add or update an instance (`{ id, name?, url, roles?, priority?, persist?, maxContextTokens? }`). |
| `POST /api/instances/:id/check` | Trigger a health & context check on a single instance. |
| `DELETE /api/instances/:id` | Remove an instance from the pool (and from `instances.json` if persisted). |
| `POST /mcp` | Standard MCP JSON-RPC 2.0 endpoint over HTTP. |

---

## 6. Troubleshooting

| Symptom | Likely Cause | Recommended Action |
| :--- | :--- | :--- |
| Instance stays `OFFLINE` / `DEGRADED` | Remote LM Studio / Ollama server is stopped, firewall blocks port `1234`/`11434`, or wrong URL. | Check the inline `Last error` on the instance card and verify connectivity (`curl http://<ip>:<port>/v1/models`). |
| Context max shows `—` | Backend does not expose `/api/v0/models` or `/api/ps`, or no model is currently loaded. | Load a model on the target server or set the optional **Max Context Tokens** override when adding the instance. |
| Added instance disappears after reboot | Instance was added with **Persist across restarts** unchecked, or `/data` volume is not mounted in Docker. | Ensure **Persist across restarts** is checked (`PERSISTED` badge visible) and verify the `lmstudio_connector_data:/data` volume mount in `docker-compose.yml`. |
| Remote Fallback triggered | All configured local instances failed or timed out simultaneously. | Inspect the **Failover & Error Logs** panel for the root cause (OOM, timeout, or network outage) and restore at least one local node. |
