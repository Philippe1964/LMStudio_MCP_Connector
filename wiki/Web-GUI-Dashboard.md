# Web GUI Dashboard & Real-Time Monitoring

The Daemon mode in **LM Studio MCP Connector v2.0** embeds a native HTTP server and a responsive Single-Page Application (SPA) built exclusively with Node.js standard libraries (zero third-party dependencies).

---

## 🚀 Starting the Daemon & Web GUI

```bash
# Launch on default port (9123):
node dist/index.js --daemon

# Launch on custom port with multiple cluster nodes:
node dist/index.js --daemon --port 9123 --instances "http://127.0.0.1:1234,http://192.0.2.10:1234,http://192.0.2.20:1234"
```

Open the dashboard in your web browser:  
👉 **`http://127.0.0.1:9123/`**

---

## 🖥️ Dashboard Features

```text
┌────────────────────────────────────────────────────────────────────────────────┐
│  LM Studio MCP Connector [ ONLINE ]               [ ⚡ Quick Healthcheck ]     │
│  Multi-Instance Load Balancer, Circuit Breaker & Fallback Controller          │
├────────────────────────────────────────────────────────────────────────────────┤
│  [ 2 / 2 ]        [ 1 ]            [ 2 ]            [ 42 ]          [ 0 ]     │
│  Active Inst.   In-Flight       Queued Req.      Processed OK   Failovers/Err.│
├────────────────────────────────────────────────────────────────────────────────┤
│  Configured LM Studio Instances                                                │
│  ┌──────────────────────────┐ ┌──────────────────────────┐                    │
│  │ gpu-01 [ONLINE]          │ │ gpu-02 [HALF_OPEN]       │                    │
│  │ http://127.0.0.1:1234    │ │ http://192.0.2.10:1234   │                    │
│  │ Roles: all | Group: code │ │ Roles: all | Group: code │                    │
│  │ Inference EMA: 1420ms    │ │ ⏳ Cooldown: 12s left    │                    │
│  │ In-Flight: 1 / 1         │ │ In-Flight: 0 / 1         │                    │
│  │ [Test]          [Delete] │ │ [Test]          [Delete] │                    │
│  └──────────────────────────┘ └──────────────────────────┘                    │
├────────────────────────────────────────────────────────────────────────────────┤
│  Add a New Instance                                                            │
│  [ ID ] [ Name ] [ URL ] [ Role ] [ Max Context ] [ Max Concurrency ] [ Group ]│
│  [ ＋ Add Instance to Pool ]                                                  │
└────────────────────────────────────────────────────────────────────────────────┘
```

1. **Real-Time Global Metrics**:
   - Active instances (`ONLINE` / `HALF_OPEN`) over total configured nodes.
   - Live in-flight requests currently being processed across GPUs.
   - **Queued Requests** waiting in the centralized work-stealing dispatch queue.
   - Successful completions and failover/error counters.
2. **Fallback Alert Banner**:
   - Displays a prominent red warning whenever **all** local nodes are offline, signaling active remote model fallback.
3. **Detailed Instance Cards**:
   - Live status badges: 🟢 `ONLINE`, 🔵 `HALF_OPEN`, 🟡 `DEGRADED`, 🔴 `OFFLINE`.
   - Real **Inference EMA** latency alongside lightweight health-check ping RTT.
   - Active concurrency slot usage (`In-Flight: X / maxConcurrency`), `Equivalence Group`, context window bar, and live **Cooldown** countdown pill when an instance is throttled.
4. **Hot Configuration Management**:
   - Form to add or update instances dynamically (`roles`, `maxContextTokens`, `maxConcurrency`, `equivalenceGroup`, persistence toggle) without restarting the daemon.
5. **Server-Sent Events (SSE)**:
   - Dashboard subscribes to `/api/events`, receiving instant state pushes without page refresh.

---

## 📡 REST API Reference

The embedded HTTP server exposes the following endpoints:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Web GUI Dashboard HTML page. |
| `GET` | `/api/status` | Returns complete pool report, `queuedRequests`, latencies, cooldowns, and metric counters (JSON). |
| `GET` | `/api/logs` | Returns recent structured failover, cooldown, queue-timeout, and recovery logs (JSON). |
| `DELETE` | `/api/logs` | Clears in-memory failover logs. |
| `POST` | `/api/healthcheck` | Triggers an immediate health probe across all instances. |
| `POST` | `/api/instances/:id/check` | Triggers a health probe for a specific instance. |
| `POST` | `/api/instances` | Adds or updates an instance (`{ id, name, url, apiKey, roles, priority, maxContextTokens, maxConcurrency, equivalenceGroup, persist }`). |
| `DELETE` | `/api/instances/:id` | Removes an instance from the pool (and persisted config if persisted). |
| `GET` | `/api/events` | Real-time Server-Sent Events (SSE) stream pushing state changes. |
| `POST` | `/mcp` or `/rpc` | HTTP endpoint executing MCP JSON-RPC 2.0 requests. |
