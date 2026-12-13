# Multi-Instance & Load Balancing

Version 2.0.0 of **LM Studio MCP Connector** aggregates multiple machines and GPUs running LM Studio (or OpenAI-compatible servers such as Ollama / vLLM / llama.cpp) into a unified, high-availability cluster.

---

## 🎯 Objectives

1. **Eliminate Single-GPU Bottlenecks**: Distribute workloads across multiple GPUs without piling requests onto a slow or saturated instance while another equivalent GPU sits idle.
2. **Role & Equivalence-Group Specialization**: Separate fast vector embedding computations from heavy chat/code generation, and group equivalent models so they share queue and failover capacity.
3. **Zero Complex Setup**: No Nginx, HAProxy, or Kubernetes required; runs natively on Node.js.

---

## 🏷️ Role Definitions & Equivalence Groups

Each instance declared in the pool can be tagged with one or multiple roles and an optional `equivalenceGroup`:

| Field | Values / Example | Purpose |
| :--- | :--- | :--- |
| `roles` | `chat`, `embeddings`, `all` | Routes `lmstudio_chat` (`chat`/`all`) and `lmstudio_embeddings` (`embeddings`/`all`). |
| `maxConcurrency` | Integer `>= 1` (default: `1`) | Maximum simultaneous inference requests dispatched to that instance. Overflow requests wait in the centralized pool queue. |
| `equivalenceGroup` | Optional string (e.g. `coding-4b`) | Groups equivalent models/instances together so requests targeting a model in the group can seamlessly dispatch and fail over across all peers in that group. |
| `priority` | Integer (default: `1`) | Breaks ties among idle instances with similar real inference latency. |

---

## ⚖️ Work-Stealing Queue & Load-Balancing Pipeline

To prevent requests from piling up on a busy GPU's HTTP socket while another GPU finishes and becomes idle, `PoolManager` uses a **centralized FIFO dispatch queue** combined with per-instance `maxConcurrency` slots:

```mermaid
flowchart TD
    A["Incoming Request (e.g. lmstudio_chat)"] --> B["Filter by role, equivalenceGroup & requestedModel"]
    B --> C["Rank by Availability Tier (ONLINE > UNKNOWN > HALF_OPEN/DEGRADED > Cooldown > OFFLINE)"]
    C --> D["Rank by Load Ratio (inFlightRequests / effectiveMaxConcurrency)"]
    D --> E["Rotate across idle peers (Round-Robin default, or priority / latency)"]
    E --> F{"Ready instance with free slot?"}
    F -- "Yes" --> G["Dispatch immediately (inFlight++)"]
    F -- "No (all eligible busy or paced)" --> H["Hold in Pool FIFO Queue (work-stealing)"]
    H --> I["Any eligible instance finishes -> drains next queued request"]
```

### Routing Strategies (`LMSTUDIO_ROUTING_STRATEGY` / `--routing-strategy`)
- **`round-robin` (default)**: Among equally-loaded healthy instances, strictly rotates requests using a monotonic dispatch sequence (`A → B → A → B`), preventing a single fast or higher-priority machine from monopolizing sequential traffic. `priority` breaks cold-start ties.
- **`priority`**: Always prefers higher `priority` instances first when idle, falling back to rotation among equal priorities.
- **`latency`**: Prefers instances with significantly lower real inference EMA latency (`>20%` difference), then priority, then rotation.

### Example Behavior
- `gpu-a` (`maxConcurrency: 1`, slow) takes Request 1.
- `gpu-b` (`maxConcurrency: 1`, fast) takes Request 2 and finishes in 2 seconds.
- Requests 3, 4, and 5 wait in the pool queue (not stuck in `gpu-a`'s socket). As soon as `gpu-b` finishes Request 2, it immediately steals Request 3, then 4, then 5 — keeping no GPU idle while work is waiting.

---

## ⚙️ Multi-Instance Configuration

### Via CLI Arguments (Comma-Separated or JSON)
```bash
# Comma-separated URLs (all tagged with role "all", maxConcurrency=1):
node dist/index.js --instances "http://127.0.0.1:1234,http://192.0.2.10:1234,http://192.0.2.20:1234" --max-concurrency 1

# Advanced JSON format (custom roles, concurrency limits, equivalence groups, priorities):
node dist/index.js --instances '[
  {"id":"gpu-local","url":"http://127.0.0.1:1234","roles":["all"],"priority":2,"maxConcurrency":1,"equivalenceGroup":"coding"},
  {"id":"gpu-lan-1","url":"http://192.0.2.10:1234","roles":["all"],"priority":1,"maxConcurrency":1,"equivalenceGroup":"coding"},
  {"id":"gpu-embed","url":"http://192.0.2.20:1234","roles":["embeddings"],"priority":1,"maxConcurrency":2}
]'
```

### Via Environment Variables (`.env`)
```env
LMSTUDIO_INSTANCES=[{"id":"gpu-01","url":"http://127.0.0.1:1234","roles":["all"],"maxConcurrency":1,"equivalenceGroup":"coding"},{"id":"gpu-02","url":"http://192.0.2.10:1234","roles":["all"],"maxConcurrency":1,"equivalenceGroup":"coding"}]
LMSTUDIO_MAX_CONCURRENCY=1
LMSTUDIO_ROUTING_STRATEGY=round-robin
LMSTUDIO_QUEUE_TIMEOUT_MS=120000
LMSTUDIO_MAX_QUEUE_SIZE=100
```

### Via the Embedded Web Dashboard
Navigate to `http://127.0.0.1:9123/` and use the **Add a New Instance** form to configure `Max Concurrency` and `Equivalence Group` dynamically with zero downtime.
