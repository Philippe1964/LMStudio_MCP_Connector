/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 * Verified and validated by automated strict Quality Gate (TypeScript strict, test suites).
 *
 * Server Configuration & CLI Arguments Parser
 */

import type { InstanceConfig, RoutingStrategy } from "./types.js";
import { getDefaultPersistFilePath, loadPersistedInstances } from "./persistence.js";

export interface ServerConfig {
  baseUrl: string;
  apiKey?: string | undefined;
  fallbackChatModel: string;
  fallbackEmbedModel: string;
  timeoutMs: number;
  proxyTimeoutMs?: number | undefined;
  daemon: boolean;
  daemonPort: number;
  daemonUrl?: string | undefined;
  autoProxy: boolean;
  instances: InstanceConfig[];
  healthCheckIntervalMs: number;
  maxConsecutiveFailures: number;
  defaultMaxConcurrency?: number | undefined;
  cooldownBaseMs?: number | undefined;
  cooldownMaxMs?: number | undefined;
  queueTimeoutMs?: number | undefined;
  maxQueueSize?: number | undefined;
  halfOpenPacingMs?: number | undefined;
  routingStrategy?: RoutingStrategy | undefined;
  persistFilePath?: string | undefined;
}

export const DEFAULT_BASE_URL = "http://127.0.0.1:1234";
export const DEFAULT_FALLBACK_CHAT_MODEL = "default";
export const DEFAULT_FALLBACK_EMBED_MODEL = "text-embedding-nomic-embed-text-v1.5";
export const DEFAULT_TIMEOUT_MS = 60000;
export const DEFAULT_PROXY_TIMEOUT_MS = 300000;
export const DEFAULT_DAEMON_PORT = 9123;
export const DEFAULT_HEALTH_CHECK_INTERVAL_MS = 15000;
export const DEFAULT_MAX_CONSECUTIVE_FAILURES = 3;
export const DEFAULT_MAX_CONCURRENCY = 1;
export const DEFAULT_COOLDOWN_BASE_MS = 15000;
export const DEFAULT_COOLDOWN_MAX_MS = 120000;
export const DEFAULT_QUEUE_TIMEOUT_MS = 120000;
export const DEFAULT_MAX_QUEUE_SIZE = 100;
export const DEFAULT_HALF_OPEN_PACING_MS = 3000;
export const DEFAULT_ROUTING_STRATEGY: RoutingStrategy = "round-robin";

function parseRoutingStrategy(raw: string | undefined): RoutingStrategy | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "round-robin" || normalized === "priority" || normalized === "latency") {
    return normalized;
  }
  return undefined;
}

export function parseInstancesString(raw: string): InstanceConfig[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown[];
      const result: InstanceConfig[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i];
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          const url = typeof obj["url"] === "string" ? obj["url"].replace(/\/+$/, "") : "";
          if (url) {
            const apiKey =
              typeof obj["apiKey"] === "string" && obj["apiKey"].trim().length > 0
                ? obj["apiKey"].trim()
                : undefined;
            result.push({
              id: typeof obj["id"] === "string" ? obj["id"] : `instance-${i + 1}`,
              name: typeof obj["name"] === "string" ? obj["name"] : undefined,
              url,
              apiKey,
              roles: Array.isArray(obj["roles"])
                ? (obj["roles"] as InstanceConfig["roles"])
                : ["all"],
              priority: typeof obj["priority"] === "number" ? obj["priority"] : 1,
              persisted: typeof obj["persisted"] === "boolean" ? obj["persisted"] : undefined,
              maxContextTokens:
                typeof obj["maxContextTokens"] === "number" && obj["maxContextTokens"] > 0
                  ? Math.floor(obj["maxContextTokens"])
                  : undefined,
              maxConcurrency:
                typeof obj["maxConcurrency"] === "number" && obj["maxConcurrency"] > 0
                  ? Math.floor(obj["maxConcurrency"])
                  : undefined,
              equivalenceGroup:
                typeof obj["equivalenceGroup"] === "string" && obj["equivalenceGroup"].trim().length > 0
                  ? obj["equivalenceGroup"].trim()
                  : undefined,
            });
          }
        }
      }
      if (result.length > 0) return result;
    } catch {
      // Fallback to comma-separated
    }
  }

  return trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((url, idx) => ({
      id: `instance-${idx + 1}`,
      url: url.replace(/\/+$/, ""),
      roles: ["all"],
      priority: 1,
    }));
}

export function parseCliAndEnvConfig(argv: string[] = process.argv.slice(2)): ServerConfig {
  let baseUrl = process.env.LMSTUDIO_API_URL || process.env.LMSTUDIO_URL || DEFAULT_BASE_URL;
  let fallbackChatModel =
    process.env.LMSTUDIO_MODEL ||
    process.env.LMSTUDIO_CHAT_MODEL ||
    process.env.LMSTUDIO_FALLBACK_CHAT_MODEL ||
    DEFAULT_FALLBACK_CHAT_MODEL;
  let fallbackEmbedModel =
    process.env.LMSTUDIO_EMBED_MODEL ||
    process.env.LMSTUDIO_FALLBACK_EMBED_MODEL ||
    DEFAULT_FALLBACK_EMBED_MODEL;
  let timeoutMs = process.env.LMSTUDIO_TIMEOUT_MS
    ? parseInt(process.env.LMSTUDIO_TIMEOUT_MS, 10)
    : DEFAULT_TIMEOUT_MS;
  let explicitProxyTimeoutMs = process.env.LMSTUDIO_PROXY_TIMEOUT_MS
    ? parseInt(process.env.LMSTUDIO_PROXY_TIMEOUT_MS, 10)
    : undefined;
  if (
    explicitProxyTimeoutMs !== undefined &&
    (Number.isNaN(explicitProxyTimeoutMs) || explicitProxyTimeoutMs < 1)
  ) {
    explicitProxyTimeoutMs = undefined;
  }
  let daemon =
    process.env.LMSTUDIO_DAEMON === "true" ||
    process.env.LMSTUDIO_DAEMON === "1";
  let daemonPort = process.env.LMSTUDIO_DAEMON_PORT
    ? parseInt(process.env.LMSTUDIO_DAEMON_PORT, 10)
    : DEFAULT_DAEMON_PORT;
  let daemonUrl = process.env.LMSTUDIO_DAEMON_URL || undefined;
  let autoProxy = process.env.LMSTUDIO_AUTO_PROXY !== "false" && process.env.LMSTUDIO_AUTO_PROXY !== "0";
  let healthCheckIntervalMs = process.env.LMSTUDIO_HEALTH_INTERVAL_MS
    ? parseInt(process.env.LMSTUDIO_HEALTH_INTERVAL_MS, 10)
    : DEFAULT_HEALTH_CHECK_INTERVAL_MS;
  let maxConsecutiveFailures = DEFAULT_MAX_CONSECUTIVE_FAILURES;
  let defaultMaxConcurrency = process.env.LMSTUDIO_MAX_CONCURRENCY
    ? parseInt(process.env.LMSTUDIO_MAX_CONCURRENCY, 10)
    : DEFAULT_MAX_CONCURRENCY;
  if (Number.isNaN(defaultMaxConcurrency) || defaultMaxConcurrency < 1) {
    defaultMaxConcurrency = DEFAULT_MAX_CONCURRENCY;
  }
  let cooldownBaseMs = process.env.LMSTUDIO_COOLDOWN_BASE_MS
    ? parseInt(process.env.LMSTUDIO_COOLDOWN_BASE_MS, 10)
    : DEFAULT_COOLDOWN_BASE_MS;
  if (Number.isNaN(cooldownBaseMs) || cooldownBaseMs < 0) {
    cooldownBaseMs = DEFAULT_COOLDOWN_BASE_MS;
  }
  let cooldownMaxMs = process.env.LMSTUDIO_COOLDOWN_MAX_MS
    ? parseInt(process.env.LMSTUDIO_COOLDOWN_MAX_MS, 10)
    : DEFAULT_COOLDOWN_MAX_MS;
  if (Number.isNaN(cooldownMaxMs) || cooldownMaxMs < 0) {
    cooldownMaxMs = DEFAULT_COOLDOWN_MAX_MS;
  }
  let queueTimeoutMs = process.env.LMSTUDIO_QUEUE_TIMEOUT_MS
    ? parseInt(process.env.LMSTUDIO_QUEUE_TIMEOUT_MS, 10)
    : DEFAULT_QUEUE_TIMEOUT_MS;
  if (Number.isNaN(queueTimeoutMs) || queueTimeoutMs < 1) {
    queueTimeoutMs = DEFAULT_QUEUE_TIMEOUT_MS;
  }
  let maxQueueSize = process.env.LMSTUDIO_MAX_QUEUE_SIZE
    ? parseInt(process.env.LMSTUDIO_MAX_QUEUE_SIZE, 10)
    : DEFAULT_MAX_QUEUE_SIZE;
  if (Number.isNaN(maxQueueSize) || maxQueueSize < 1) {
    maxQueueSize = DEFAULT_MAX_QUEUE_SIZE;
  }
  let halfOpenPacingMs = process.env.LMSTUDIO_HALF_OPEN_PACING_MS
    ? parseInt(process.env.LMSTUDIO_HALF_OPEN_PACING_MS, 10)
    : DEFAULT_HALF_OPEN_PACING_MS;
  if (Number.isNaN(halfOpenPacingMs) || halfOpenPacingMs < 0) {
    halfOpenPacingMs = DEFAULT_HALF_OPEN_PACING_MS;
  }
  let routingStrategy: RoutingStrategy =
    parseRoutingStrategy(process.env.LMSTUDIO_ROUTING_STRATEGY) ?? DEFAULT_ROUTING_STRATEGY;
  let persistFilePath = getDefaultPersistFilePath();

  let instances: InstanceConfig[] = [];
  if (process.env.LMSTUDIO_INSTANCES) {
    instances = parseInstancesString(process.env.LMSTUDIO_INSTANCES);
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    // Daemon flag
    if (arg === "--daemon" || arg === "-d") {
      daemon = true;
    }
    // No-proxy / standalone flag
    else if (arg === "--no-proxy" || arg === "--standalone" || arg === "--no-daemon-proxy") {
      autoProxy = false;
    }
    // Explicit daemon URL flag
    else if (arg === "--daemon-url" && argv[i + 1]) {
      daemonUrl = argv[++i]!;
    } else if (arg.startsWith("--daemon-url=")) {
      daemonUrl = arg.split("=")[1] ?? daemonUrl;
    }
    // Daemon port flags: --daemon-port, --port, -p
    else if ((arg === "--daemon-port" || arg === "--port" || arg === "-p") && argv[i + 1]) {
      const parsed = parseInt(argv[++i]!, 10);
      if (!Number.isNaN(parsed) && parsed > 0) daemonPort = parsed;
    } else if (arg.startsWith("--daemon-port=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) daemonPort = parsed;
    } else if (arg.startsWith("--port=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) daemonPort = parsed;
    } else if (arg.startsWith("-p=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) daemonPort = parsed;
    }
    // Instances flag: --instances <list>
    else if (arg === "--instances" && argv[i + 1]) {
      instances = parseInstancesString(argv[++i]!);
    } else if (arg.startsWith("--instances=")) {
      instances = parseInstancesString(arg.split("=")[1] ?? "");
    }
    // Base URL flags: --url <val>, -u <val>, --url=<val>, -u=<val>
    else if ((arg === "--url" || arg === "-u") && argv[i + 1]) {
      baseUrl = argv[++i]!;
    } else if (arg.startsWith("--url=")) {
      baseUrl = arg.split("=")[1] ?? baseUrl;
    } else if (arg.startsWith("-u=")) {
      baseUrl = arg.split("=")[1] ?? baseUrl;
    }
    // Chat model flags: --fallback-chat-model, --model, -m
    else if ((arg === "--fallback-chat-model" || arg === "--model" || arg === "-m") && argv[i + 1]) {
      fallbackChatModel = argv[++i]!;
    } else if (arg.startsWith("--fallback-chat-model=")) {
      fallbackChatModel = arg.split("=")[1] ?? fallbackChatModel;
    } else if (arg.startsWith("--model=")) {
      fallbackChatModel = arg.split("=")[1] ?? fallbackChatModel;
    } else if (arg.startsWith("-m=")) {
      fallbackChatModel = arg.split("=")[1] ?? fallbackChatModel;
    }
    // Embed model flags: --fallback-embed-model, --embed-model
    else if ((arg === "--fallback-embed-model" || arg === "--embed-model") && argv[i + 1]) {
      fallbackEmbedModel = argv[++i]!;
    } else if (arg.startsWith("--fallback-embed-model=")) {
      fallbackEmbedModel = arg.split("=")[1] ?? fallbackEmbedModel;
    } else if (arg.startsWith("--embed-model=")) {
      fallbackEmbedModel = arg.split("=")[1] ?? fallbackEmbedModel;
    }
    // Max concurrency flag: --max-concurrency <n>
    else if (arg === "--max-concurrency" && argv[i + 1]) {
      const parsed = parseInt(argv[++i]!, 10);
      if (!Number.isNaN(parsed) && parsed > 0) defaultMaxConcurrency = parsed;
    } else if (arg.startsWith("--max-concurrency=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) defaultMaxConcurrency = parsed;
    }
    // Routing strategy flag: --routing-strategy <round-robin|priority|latency>
    else if (arg === "--routing-strategy" && argv[i + 1]) {
      const parsed = parseRoutingStrategy(argv[++i]);
      if (parsed) routingStrategy = parsed;
    } else if (arg.startsWith("--routing-strategy=")) {
      const parsed = parseRoutingStrategy(arg.split("=")[1]);
      if (parsed) routingStrategy = parsed;
    }
    // Persist file flag: --persist-file <path>
    else if (arg === "--persist-file" && argv[i + 1]) {
      persistFilePath = argv[++i]!;
    } else if (arg.startsWith("--persist-file=")) {
      persistFilePath = arg.split("=")[1] ?? persistFilePath;
    }
    // Proxy timeout flag: --proxy-timeout <ms>
    else if (arg === "--proxy-timeout" && argv[i + 1]) {
      const parsed = parseInt(argv[++i]!, 10);
      if (!Number.isNaN(parsed) && parsed > 0) explicitProxyTimeoutMs = parsed;
    } else if (arg.startsWith("--proxy-timeout=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) explicitProxyTimeoutMs = parsed;
    }
    // Timeout flags: --timeout, -t
    else if ((arg === "--timeout" || arg === "-t") && argv[i + 1]) {
      const parsed = parseInt(argv[++i]!, 10);
      if (!Number.isNaN(parsed) && parsed > 0) timeoutMs = parsed;
    } else if (arg.startsWith("--timeout=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) timeoutMs = parsed;
    } else if (arg.startsWith("-t=")) {
      const parsed = parseInt(arg.split("=")[1] ?? "", 10);
      if (!Number.isNaN(parsed) && parsed > 0) timeoutMs = parsed;
    }
  }

  // Clean trailing slashes
  baseUrl = baseUrl.replace(/\/+$/, "");

  // Merge persisted instances saved across restarts (without duplicating explicit CLI/env IDs)
  const persistedInstances = loadPersistedInstances(persistFilePath);
  if (persistedInstances.length > 0) {
    const existingIds = new Set(instances.map((i) => i.id));
    for (const pInst of persistedInstances) {
      if (!existingIds.has(pInst.id)) {
        instances.push(pInst);
        existingIds.add(pInst.id);
      }
    }
  }

  // If no instances explicitly defined or persisted, register default baseUrl as primary instance
  if (instances.length === 0) {
    instances.push({
      id: "primary",
      name: "Primary LM Studio",
      url: baseUrl,
      roles: ["all"],
      priority: 1,
    });
  }

  // Align proxy timeout to accommodate multi-instance failover + queue wait unless explicitly overridden
  const proxyTimeoutMs =
    explicitProxyTimeoutMs ??
    Math.max(DEFAULT_PROXY_TIMEOUT_MS, timeoutMs * Math.max(2, instances.length) + queueTimeoutMs);

  return {
    baseUrl,
    fallbackChatModel,
    fallbackEmbedModel,
    timeoutMs,
    proxyTimeoutMs,
    daemon,
    daemonPort,
    daemonUrl,
    autoProxy,
    instances,
    healthCheckIntervalMs,
    maxConsecutiveFailures,
    defaultMaxConcurrency,
    cooldownBaseMs,
    cooldownMaxMs,
    queueTimeoutMs,
    maxQueueSize,
    halfOpenPacingMs,
    routingStrategy,
    persistFilePath,
  };
}
