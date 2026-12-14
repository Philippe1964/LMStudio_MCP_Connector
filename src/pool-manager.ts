/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 * Verified and validated by automated strict Quality Gate (TypeScript strict, test suites).
 *
 * LM Studio Multi-Instance Pool Manager, Work-Stealing Queue, Load Balancer & Circuit Breaker
 */

import { EventEmitter } from "node:events";
import { LmStudioClient } from "./lmstudio-client.js";
import {
  DEFAULT_COOLDOWN_BASE_MS,
  DEFAULT_COOLDOWN_MAX_MS,
  DEFAULT_HALF_OPEN_PACING_MS,
  DEFAULT_MAX_CONCURRENCY,
  DEFAULT_MAX_QUEUE_SIZE,
  DEFAULT_QUEUE_TIMEOUT_MS,
  DEFAULT_ROUTING_STRATEGY,
  type ServerConfig,
} from "./config.js";
import {
  getDefaultPersistFilePath,
  removePersistedInstance,
  savePersistedInstance,
} from "./persistence.js";
import type {
  FailoverLogEntry,
  InstanceConfig,
  InstanceMetrics,
  InstanceRole,
  InstanceRuntimeState,
  PoolStatusReport,
  RoutingStrategy,
} from "./types.js";
import { REMOTE_FALLBACK_DIRECTIVE } from "./types.js";

const MAX_LOG_ENTRIES = 100;
const EMA_ALPHA = 0.3;
const LATENCY_TIE_TOLERANCE = 0.2;
const HALF_OPEN_RECOVERY_SUCCESSES = 2;

export class AllInstancesUnavailableError extends Error {
  public readonly report: PoolStatusReport;
  public readonly fallbackDirective: string;

  constructor(report: PoolStatusReport, message?: string) {
    const defaultMsg =
      message ||
      `All ${report.totalCount} local LM Studio instance(s) are currently unavailable or offline.`;
    super(defaultMsg);
    this.name = "AllInstancesUnavailableError";
    this.report = report;
    this.fallbackDirective = REMOTE_FALLBACK_DIRECTIVE;
  }
}

export interface ManagedInstance extends InstanceRuntimeState {
  client: LmStudioClient;
  /**
   * True when the instance suffered an actual inference failure and must pass
   * HALF_OPEN progressive recovery before returning to full ONLINE capacity.
   * Pure health-check outages (such as a cold-boot startup race) leave this
   * false so the instance promotes directly to ONLINE once reachable.
   */
  pendingInferenceRecovery: boolean;
}

export interface ExecuteOptions {
  requestedModel?: string | undefined;
  equivalenceGroup?: string | undefined;
  queueTimeoutMs?: number | undefined;
}

interface QueuedWaiter {
  role: InstanceRole;
  attemptedIds: ReadonlySet<string>;
  options?: ExecuteOptions | undefined;
  resolve: (instance: ManagedInstance | null) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  enqueuedAt: number;
}

export class PoolManager extends EventEmitter {
  private readonly config: ServerConfig;
  private readonly persistFilePath: string;
  private readonly defaultMaxConcurrency: number;
  private readonly cooldownBaseMs: number;
  private readonly cooldownMaxMs: number;
  private readonly queueTimeoutMs: number;
  private readonly maxQueueSize: number;
  private readonly halfOpenPacingMs: number;
  private readonly routingStrategy: RoutingStrategy;

  private readonly instances = new Map<string, ManagedInstance>();
  private readonly logs: FailoverLogEntry[] = [];
  private readonly waitQueue: QueuedWaiter[] = [];
  private readonly instanceTimers = new Map<string, NodeJS.Timeout>();
  private logSeq = 0;
  private dispatchSeq = 0;
  private healthIntervalTimer: NodeJS.Timeout | null = null;
  private isDestroyed = false;

  constructor(config: ServerConfig) {
    super();
    this.config = config;
    this.persistFilePath = config.persistFilePath ?? getDefaultPersistFilePath();
    this.defaultMaxConcurrency = Math.max(
      1,
      Math.floor(config.defaultMaxConcurrency ?? DEFAULT_MAX_CONCURRENCY)
    );
    this.cooldownBaseMs = Math.max(0, Math.floor(config.cooldownBaseMs ?? DEFAULT_COOLDOWN_BASE_MS));
    this.cooldownMaxMs = Math.max(
      this.cooldownBaseMs,
      Math.floor(config.cooldownMaxMs ?? DEFAULT_COOLDOWN_MAX_MS)
    );
    this.queueTimeoutMs = Math.max(1, Math.floor(config.queueTimeoutMs ?? DEFAULT_QUEUE_TIMEOUT_MS));
    this.maxQueueSize = Math.max(1, Math.floor(config.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE));
    this.halfOpenPacingMs = Math.max(
      0,
      Math.floor(config.halfOpenPacingMs ?? DEFAULT_HALF_OPEN_PACING_MS)
    );
    this.routingStrategy = config.routingStrategy ?? DEFAULT_ROUTING_STRATEGY;

    for (const instConfig of config.instances) {
      this.registerInstance(instConfig);
    }
  }

  public getQueuedCount(): number {
    return this.waitQueue.length;
  }

  public getLogs(limit = 50): FailoverLogEntry[] {
    if (limit <= 0) return [];
    return this.logs.slice(0, limit).map((entry) => ({ ...entry }));
  }

  public clearLogs(): void {
    this.logs.length = 0;
    this.emitChange();
  }

  private recordLog(entry: Omit<FailoverLogEntry, "id" | "timestamp">): void {
    const fullEntry: FailoverLogEntry = {
      id: `log-${Date.now()}-${++this.logSeq}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.logs.unshift(fullEntry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.length = MAX_LOG_ENTRIES;
    }
    if (!this.isDestroyed) {
      this.emit("logAdded", fullEntry);
    }
  }

  public recordContextUsage(instanceId: string, usedTokens: number): void {
    const instance = this.instances.get(instanceId);
    if (!instance || !Number.isFinite(usedTokens) || usedTokens < 0) return;
    instance.metrics.contextUsedTokens = Math.floor(usedTokens);
    this.emitChange();
  }

  private getConfiguredMaxConcurrency(instConfig: InstanceConfig): number {
    if (
      typeof instConfig.maxConcurrency === "number" &&
      Number.isFinite(instConfig.maxConcurrency) &&
      instConfig.maxConcurrency >= 1
    ) {
      return Math.floor(instConfig.maxConcurrency);
    }
    return this.defaultMaxConcurrency;
  }

  public getEffectiveMaxConcurrency(inst: ManagedInstance): number {
    if (inst.health === "HALF_OPEN" || inst.health === "DEGRADED") {
      return 1;
    }
    return this.getConfiguredMaxConcurrency(inst.config);
  }

  public isInCooldown(inst: ManagedInstance, now = Date.now()): boolean {
    const until = inst.metrics.cooldownUntil;
    return until !== undefined && now < until;
  }

  public isInPacingDelay(inst: ManagedInstance, now = Date.now()): boolean {
    if (inst.health !== "HALF_OPEN" && inst.health !== "DEGRADED") return false;
    if (this.halfOpenPacingMs <= 0) return false;
    const last = inst.metrics.lastDispatchedAt;
    return last !== undefined && now < last + this.halfOpenPacingMs;
  }

  private clearInstanceTimer(id: string): void {
    const existing = this.instanceTimers.get(id);
    if (existing) {
      clearTimeout(existing);
      this.instanceTimers.delete(id);
    }
  }

  private scheduleInstanceWakeup(inst: ManagedInstance, delayMs: number, transitionHalfOpen: boolean): void {
    if (this.isDestroyed) return;
    const id = inst.config.id;
    this.clearInstanceTimer(id);

    const safeDelay = Math.max(1, Math.ceil(delayMs));
    const timer = setTimeout(() => {
      this.instanceTimers.delete(id);
      if (this.isDestroyed) return;
      const current = this.instances.get(id);
      if (!current) return;

      const now = Date.now();
      if (transitionHalfOpen && !this.isInCooldown(current, now)) {
        current.metrics.cooldownUntil = undefined;
        if (current.health === "OFFLINE" || current.health === "DEGRADED") {
          current.health = "HALF_OPEN";
          current.metrics.consecutiveSuccesses = 0;
        }
      }

      this.drainQueue();
      this.emitChange();
    }, safeDelay);

    if (timer.unref) {
      timer.unref();
    }
    this.instanceTimers.set(id, timer);
  }

  private registerInstance(instConfig: InstanceConfig): ManagedInstance {
    const client = new LmStudioClient({
      baseUrl: instConfig.url,
      apiKey: instConfig.apiKey,
      fallbackChatModel: this.config.fallbackChatModel,
      fallbackEmbedModel: this.config.fallbackEmbedModel,
      timeoutMs: this.config.timeoutMs,
      daemon: this.config.daemon,
      daemonPort: this.config.daemonPort,
      autoProxy: false,
      instances: [],
      healthCheckIntervalMs: this.config.healthCheckIntervalMs,
      maxConsecutiveFailures: this.config.maxConsecutiveFailures,
    });

    const configuredMax = this.getConfiguredMaxConcurrency(instConfig);

    const metrics: InstanceMetrics = {
      totalRequests: 0,
      failedRequests: 0,
      inFlightRequests: 0,
      maxConcurrency: configuredMax,
      latencyMs: 0,
      loadedModels: [],
      contextMaxTokens: instConfig.maxContextTokens,
    };

    const managed: ManagedInstance = {
      config: instConfig,
      health: "UNKNOWN",
      metrics,
      consecutiveFailures: 0,
      client,
      pendingInferenceRecovery: false,
    };

    this.instances.set(instConfig.id, managed);
    return managed;
  }

  public addOrUpdateInstance(
    instConfig: InstanceConfig,
    options?: { persist?: boolean | undefined }
  ): void {
    const shouldPersist = options?.persist ?? instConfig.persisted;
    const normalizedConfig: InstanceConfig = {
      ...instConfig,
      url: instConfig.url.replace(/\/+$/, ""),
      persisted: shouldPersist === true ? true : undefined,
      maxConcurrency:
        typeof instConfig.maxConcurrency === "number" && instConfig.maxConcurrency >= 1
          ? Math.floor(instConfig.maxConcurrency)
          : undefined,
      equivalenceGroup:
        typeof instConfig.equivalenceGroup === "string" && instConfig.equivalenceGroup.trim().length > 0
          ? instConfig.equivalenceGroup.trim()
          : undefined,
    };

    const existing = this.instances.get(normalizedConfig.id);
    if (existing) {
      existing.config = normalizedConfig;
      existing.metrics.maxConcurrency = this.getConfiguredMaxConcurrency(normalizedConfig);
      if (normalizedConfig.maxContextTokens !== undefined) {
        existing.metrics.contextMaxTokens = normalizedConfig.maxContextTokens;
      }
      // Re-instantiate client if URL or API key changed
      if (
        existing.client.getBaseUrl() !== normalizedConfig.url ||
        existing.client.getApiKey() !== normalizedConfig.apiKey
      ) {
        existing.client = new LmStudioClient({
          baseUrl: normalizedConfig.url,
          apiKey: normalizedConfig.apiKey,
          fallbackChatModel: this.config.fallbackChatModel,
          fallbackEmbedModel: this.config.fallbackEmbedModel,
          timeoutMs: this.config.timeoutMs,
          daemon: this.config.daemon,
          daemonPort: this.config.daemonPort,
          autoProxy: false,
          instances: [],
          healthCheckIntervalMs: this.config.healthCheckIntervalMs,
          maxConsecutiveFailures: this.config.maxConsecutiveFailures,
        });
        existing.health = "UNKNOWN";
        existing.pendingInferenceRecovery = false;
        existing.consecutiveFailures = 0;
        existing.metrics.cooldownUntil = undefined;
        existing.metrics.consecutiveSuccesses = 0;
        existing.metrics.inferenceLatencyMs = undefined;
        existing.metrics.contextUsedTokens = undefined;
        existing.metrics.contextMaxTokens = normalizedConfig.maxContextTokens;
        this.clearInstanceTimer(normalizedConfig.id);
      }
    } else {
      this.registerInstance(normalizedConfig);
    }

    if (options?.persist === true) {
      savePersistedInstance(normalizedConfig, this.persistFilePath);
    } else if (options?.persist === false) {
      removePersistedInstance(normalizedConfig.id, this.persistFilePath);
    }

    this.drainQueue();
    this.emitChange();
  }

  public removeInstance(id: string): boolean {
    const existing = this.instances.get(id);
    this.clearInstanceTimer(id);
    const deleted = this.instances.delete(id);
    if (deleted) {
      if (existing?.config.persisted) {
        removePersistedInstance(id, this.persistFilePath);
      }
      this.drainQueue();
      this.emitChange();
    }
    return deleted;
  }

  public getInstances(): ManagedInstance[] {
    return Array.from(this.instances.values());
  }

  public getInstance(id: string): ManagedInstance | undefined {
    return this.instances.get(id);
  }

  public getPoolReport(): PoolStatusReport {
    const instances = Array.from(this.instances.values());
    const reportList = instances.map((inst) => {
      const { apiKey: _redactedApiKey, ...safeConfig } = inst.config;
      return {
        config: safeConfig,
        health: inst.health,
        metrics: {
          ...inst.metrics,
          maxConcurrency: this.getEffectiveMaxConcurrency(inst),
        },
        consecutiveFailures: inst.consecutiveFailures,
        activeModelNames: inst.metrics.loadedModels,
      };
    });

    const activeCount = instances.filter(
      (i) => i.health === "ONLINE" || i.health === "HALF_OPEN"
    ).length;
    const totalCount = instances.length;
    const allOffline = totalCount > 0 && activeCount === 0;

    return {
      instances: reportList,
      activeCount,
      totalCount,
      queuedRequests: this.waitQueue.length,
      allOffline,
      recentLogs: this.getLogs(50),
    };
  }

  private availabilityTier(inst: ManagedInstance, now: number): number {
    if (this.isInCooldown(inst, now)) {
      return 1;
    }
    if (inst.health === "ONLINE") return 4;
    if (inst.health === "HALF_OPEN") {
      // Eligible HALF_OPEN instances (outside cooldown and pacing delay) share tier 4
      // so they receive probe traffic instead of being starved by idle ONLINE peers.
      // They remain throttled to maxConcurrency = 1 and halfOpenPacingMs.
      return this.isInPacingDelay(inst, now) ? 2 : 4;
    }
    if (inst.health === "UNKNOWN") return 3;
    if (inst.health === "DEGRADED") return 2;
    return 0; // OFFLINE
  }

  private rankCandidates(pool: readonly ManagedInstance[], now: number): ManagedInstance[] {
    return [...pool].sort((a, b) => {
      const tierA = this.availabilityTier(a, now);
      const tierB = this.availabilityTier(b, now);
      if (tierA !== tierB) return tierB - tierA;

      // For instances in cooldown, earliest expiry comes first
      if (tierA === 1) {
        const coolA = a.metrics.cooldownUntil ?? Number.POSITIVE_INFINITY;
        const coolB = b.metrics.cooldownUntil ?? Number.POSITIVE_INFINITY;
        if (coolA !== coolB) return coolA - coolB;
      }

      // Load ratio (inFlight / effectiveMaxConcurrency) — idle instances always beat busy ones
      const ratioA = a.metrics.inFlightRequests / this.getEffectiveMaxConcurrency(a);
      const ratioB = b.metrics.inFlightRequests / this.getEffectiveMaxConcurrency(b);
      if (ratioA !== ratioB) return ratioA - ratioB;

      // Prefer non-paced instances over paced instances
      const pacedA = this.isInPacingDelay(a, now) ? 1 : 0;
      const pacedB = this.isInPacingDelay(b, now) ? 1 : 0;
      if (pacedA !== pacedB) return pacedA - pacedB;

      const seqA = a.metrics.lastDispatchSeq ?? 0;
      const seqB = b.metrics.lastDispatchSeq ?? 0;
      const prioA = a.config.priority ?? 1;
      const prioB = b.config.priority ?? 1;
      const latA = a.metrics.inferenceLatencyMs;
      const latB = b.metrics.inferenceLatencyMs;

      if (this.routingStrategy === "round-robin") {
        // Strict rotation across equally-loaded healthy instances (least-recently-dispatched first)
        if (seqA !== seqB) return seqA - seqB;
        // Cold-start tie-breaker: higher priority first, then lower latency
        if (prioA !== prioB) return prioB - prioA;
        if (latA !== undefined && latB !== undefined && latA !== latB) return latA - latB;
        return a.metrics.latencyMs - b.metrics.latencyMs;
      }

      if (this.routingStrategy === "priority") {
        if (prioA !== prioB) return prioB - prioA;
        if (seqA !== seqB) return seqA - seqB;
        if (latA !== undefined && latB !== undefined && latA !== latB) return latA - latB;
        return a.metrics.latencyMs - b.metrics.latencyMs;
      }

      // "latency" strategy: real inference latency EMA (>20% diff), then priority, then rotation
      if (latA !== undefined && latB !== undefined) {
        const maxLat = Math.max(latA, latB);
        if (maxLat > 0 && Math.abs(latA - latB) / maxLat > LATENCY_TIE_TOLERANCE) {
          return latA - latB;
        }
      }
      if (prioA !== prioB) return prioB - prioA;
      if (seqA !== seqB) return seqA - seqB;
      return a.metrics.latencyMs - b.metrics.latencyMs;
    });
  }

  /**
   * Selects candidate instances filtered by role, equivalence group, and optional model,
   * sorted by availability tier, load ratio, real inference EMA latency, priority, and LRU fairness.
   */
  public selectCandidates(role: InstanceRole, options?: ExecuteOptions): ManagedInstance[] {
    const now = Date.now();
    const groupFilter = options?.equivalenceGroup?.trim() || undefined;
    const requestedModel = options?.requestedModel?.trim() || undefined;

    const matching = Array.from(this.instances.values()).filter((inst) => {
      const roles = inst.config.roles;
      const roleMatch = roles.includes("all") || roles.includes(role);
      if (!roleMatch) return false;
      if (groupFilter !== undefined && inst.config.equivalenceGroup !== groupFilter) {
        return false;
      }
      return true;
    });

    if (matching.length === 0) return [];

    if (!requestedModel) {
      return this.rankCandidates(matching, now);
    }

    // Prefer instances carrying the requested model AND any instance sharing their equivalenceGroup
    const preferredIds = new Set<string>();
    for (const inst of matching) {
      if (inst.metrics.loadedModels.includes(requestedModel)) {
        preferredIds.add(inst.config.id);
        const eqGroup = inst.config.equivalenceGroup;
        if (eqGroup !== undefined) {
          for (const peer of matching) {
            if (peer.config.equivalenceGroup === eqGroup) {
              preferredIds.add(peer.config.id);
            }
          }
        }
      }
    }

    if (preferredIds.size === 0 || preferredIds.size === matching.length) {
      return this.rankCandidates(matching, now);
    }

    const preferred = matching.filter((i) => preferredIds.has(i.config.id));
    const fallback = matching.filter((i) => !preferredIds.has(i.config.id));
    return [...this.rankCandidates(preferred, now), ...this.rankCandidates(fallback, now)];
  }

  private tryPickReadyCandidate(
    role: InstanceRole,
    attemptedIds: ReadonlySet<string>,
    options: ExecuteOptions | undefined,
    now: number
  ): {
    ready: ManagedInstance | null;
    hasWaitable: boolean;
    earliestPacingMs: number | null;
    fallbackUnattempted: ManagedInstance | null;
  } {
    const allUnattempted = this.selectCandidates(role, options).filter(
      (c) => !attemptedIds.has(c.config.id)
    );

    if (allUnattempted.length === 0) {
      return {
        ready: null,
        hasWaitable: false,
        earliestPacingMs: null,
        fallbackUnattempted: null,
      };
    }

    let hasWaitable = false;
    let earliestPacingMs: number | null = null;

    for (const candidate of allUnattempted) {
      const inCooldown = this.isInCooldown(candidate, now);
      if (candidate.health === "OFFLINE" || inCooldown) {
        continue;
      }

      const maxConc = this.getEffectiveMaxConcurrency(candidate);
      if (candidate.metrics.inFlightRequests >= maxConc) {
        hasWaitable = true;
        continue;
      }

      if (this.isInPacingDelay(candidate, now)) {
        hasWaitable = true;
        const last = candidate.metrics.lastDispatchedAt ?? now;
        const remaining = last + this.halfOpenPacingMs - now;
        if (remaining > 0 && (earliestPacingMs === null || remaining < earliestPacingMs)) {
          earliestPacingMs = remaining;
        }
        continue;
      }

      return {
        ready: candidate,
        hasWaitable: false,
        earliestPacingMs: null,
        fallbackUnattempted: null,
      };
    }

    return {
      ready: null,
      hasWaitable,
      earliestPacingMs,
      fallbackUnattempted: allUnattempted[0] ?? null,
    };
  }

  private claimSlot(instance: ManagedInstance, now: number): ManagedInstance {
    instance.metrics.inFlightRequests++;
    instance.metrics.lastDispatchedAt = now;
    instance.metrics.lastDispatchSeq = ++this.dispatchSeq;
    this.emitChange();
    return instance;
  }

  private drainQueue(): void {
    if (this.isDestroyed || this.waitQueue.length === 0) return;

    const now = Date.now();
    let i = 0;
    while (i < this.waitQueue.length) {
      const waiter = this.waitQueue[i];
      if (!waiter) break;

      const pick = this.tryPickReadyCandidate(waiter.role, waiter.attemptedIds, waiter.options, now);
      if (pick.ready) {
        this.waitQueue.splice(i, 1);
        clearTimeout(waiter.timer);
        const claimed = this.claimSlot(pick.ready, now);
        waiter.resolve(claimed);
        continue;
      }

      if (!pick.hasWaitable) {
        // All remaining candidates became OFFLINE or entered cooldown — release waiter to fail over or fail fast
        this.waitQueue.splice(i, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(pick.fallbackUnattempted ? this.claimSlot(pick.fallbackUnattempted, now) : null);
        continue;
      }

      if (pick.earliestPacingMs !== null) {
        // Schedule wakeup for pacing delay
        const unattempted = this.selectCandidates(waiter.role, waiter.options).filter(
          (c) => !waiter.attemptedIds.has(c.config.id) && this.isInPacingDelay(c, now)
        );
        const paced = unattempted[0];
        if (paced && !this.instanceTimers.has(paced.config.id)) {
          this.scheduleInstanceWakeup(paced, pick.earliestPacingMs, false);
        }
      }

      i++;
    }
  }

  private async acquireSlot(
    role: InstanceRole,
    attemptedIds: ReadonlySet<string>,
    options?: ExecuteOptions
  ): Promise<ManagedInstance | null> {
    const now = Date.now();
    const pick = this.tryPickReadyCandidate(role, attemptedIds, options, now);

    if (pick.ready) {
      return this.claimSlot(pick.ready, now);
    }

    // If no healthy/busy/paced candidate can become free soon, do not stall in queue:
    // return fallbackUnattempted on initial attempt or when all remaining are in cooldown/offline so failover runs immediately.
    if (!pick.hasWaitable) {
      if (pick.fallbackUnattempted) {
        return this.claimSlot(pick.fallbackUnattempted, now);
      }
      return null;
    }

    if (this.waitQueue.length >= this.maxQueueSize) {
      throw new AllInstancesUnavailableError(
        this.getPoolReport(),
        `Pool dispatch queue is full (${this.maxQueueSize} waiting requests) for role '${role}'.`
      );
    }

    if (pick.earliestPacingMs !== null) {
      const paced = this.selectCandidates(role, options).find(
        (c) => !attemptedIds.has(c.config.id) && this.isInPacingDelay(c, now)
      );
      if (paced && !this.instanceTimers.has(paced.config.id)) {
        this.scheduleInstanceWakeup(paced, pick.earliestPacingMs, false);
      }
    }

    const effectiveTimeout = Math.max(1, Math.floor(options?.queueTimeoutMs ?? this.queueTimeoutMs));

    return new Promise<ManagedInstance | null>((resolve, reject) => {
      const waiter: QueuedWaiter = {
        role,
        attemptedIds,
        options,
        resolve,
        reject,
        enqueuedAt: now,
        timer: setTimeout(() => {
          const idx = this.waitQueue.indexOf(waiter);
          if (idx >= 0) {
            this.waitQueue.splice(idx, 1);
          }
          this.recordLog({
            level: "error",
            event: "queue_timeout",
            instanceId: "pool",
            url: "pool",
            role,
            message: `Request timed out waiting in dispatch queue after ${effectiveTimeout}ms.`,
          });
          this.emitChange();
          reject(
            new AllInstancesUnavailableError(
              this.getPoolReport(),
              `Timed out after ${effectiveTimeout}ms waiting for an available LM Studio instance for role '${role}'.`
            )
          );
        }, effectiveTimeout),
      };

      if (waiter.timer.unref) {
        waiter.timer.unref();
      }

      this.waitQueue.push(waiter);
      this.emitChange();
    });
  }

  /**
   * Executes an operation using the centralized work-stealing dispatch queue,
   * per-instance concurrency limits, exponential cooldown throttling, and automatic failover.
   */
  public async executeWithFailover<T>(
    role: InstanceRole,
    operation: (client: LmStudioClient, instance: ManagedInstance) => Promise<T>,
    options?: ExecuteOptions
  ): Promise<T> {
    const initialCandidates = this.selectCandidates(role, options);

    if (initialCandidates.length === 0) {
      throw new AllInstancesUnavailableError(
        this.getPoolReport(),
        `No LM Studio instance configured for role '${role}'.`
      );
    }

    // If all candidates are strictly OFFLINE and none in active cooldown, run a fast health re-probe on the first one
    const now = Date.now();
    const hasViableCandidate = initialCandidates.some(
      (c) => c.health !== "OFFLINE" && !this.isInCooldown(c, now)
    );
    if (!hasViableCandidate && initialCandidates.every((c) => c.health === "OFFLINE" && !this.isInCooldown(c, now))) {
      const candidate = initialCandidates[0];
      if (candidate) {
        const health = await candidate.client.checkHealth();
        candidate.metrics.pingLatencyMs = health.latencyMs;
        if (health.status === "ONLINE") {
          candidate.health = "HALF_OPEN";
          candidate.metrics.consecutiveSuccesses = 0;
          candidate.metrics.loadedModels = health.modelNames;
          if (candidate.metrics.inferenceLatencyMs === undefined) {
            candidate.metrics.latencyMs = health.latencyMs;
          }
        }
      }
    }

    const attemptedIds = new Set<string>();
    const errors: Array<{ instanceId: string; url: string; error: string }> = [];

    while (true) {
      const instance = await this.acquireSlot(role, attemptedIds, options);
      if (!instance) {
        break;
      }

      attemptedIds.add(instance.config.id);
      const startTime = Date.now();
      const previousHealth = instance.health;

      try {
        const result = await operation(instance.client, instance);

        // Success: update real inference EMA latency & recovery state
        const latency = Date.now() - startTime;
        const prevEma = instance.metrics.inferenceLatencyMs;
        const nextEma =
          prevEma === undefined ? latency : EMA_ALPHA * latency + (1 - EMA_ALPHA) * prevEma;
        instance.metrics.inferenceLatencyMs = Math.round(nextEma);
        instance.metrics.latencyMs = Math.round(nextEma);
        instance.metrics.totalRequests++;
        instance.consecutiveFailures = 0;
        instance.metrics.cooldownUntil = undefined;
        instance.metrics.lastError = undefined;
        instance.metrics.lastErrorAt = undefined;
        this.clearInstanceTimer(instance.config.id);

        const nextSuccesses = (instance.metrics.consecutiveSuccesses ?? 0) + 1;
        instance.metrics.consecutiveSuccesses = nextSuccesses;

        if (previousHealth === "HALF_OPEN" && nextSuccesses < HALF_OPEN_RECOVERY_SUCCESSES) {
          // Stay in HALF_OPEN (maxConcurrency = 1) until consecutive recovery successes reached
          instance.health = "HALF_OPEN";
        } else {
          instance.health = "ONLINE";
          instance.pendingInferenceRecovery = false;
          if (
            previousHealth === "OFFLINE" ||
            previousHealth === "DEGRADED" ||
            previousHealth === "HALF_OPEN"
          ) {
            this.recordLog({
              level: "info",
              event: "recovered",
              instanceId: instance.config.id,
              instanceName: instance.config.name,
              url: instance.config.url,
              role,
              message: `Instance recovered from ${previousHealth} and completed ${role} request.`,
              latencyMs: latency,
            });
          }
        }

        if (errors.length > 0) {
          const failedIds = errors.map((e) => e.instanceId).join(", ");
          this.recordLog({
            level: "info",
            event: "failover_succeeded",
            instanceId: instance.config.id,
            instanceName: instance.config.name,
            url: instance.config.url,
            role,
            message: `Failover retry succeeded for ${role} request after ${errors.length} failed attempt(s) on [${failedIds}].`,
            latencyMs: latency,
          });
        }

        return result;
      } catch (err: unknown) {
        const latency = Date.now() - startTime;
        const errMsg = err instanceof Error ? err.message : String(err);
        instance.metrics.failedRequests++;
        instance.consecutiveFailures++;
        instance.pendingInferenceRecovery = true;
        instance.metrics.consecutiveSuccesses = 0;
        instance.metrics.lastError = errMsg;
        instance.metrics.lastErrorAt = Date.now();

        const circuitJustOpened =
          instance.consecutiveFailures === this.config.maxConsecutiveFailures;

        if (instance.consecutiveFailures >= this.config.maxConsecutiveFailures) {
          instance.health = "OFFLINE";
        } else {
          instance.health = "DEGRADED";
        }

        // Apply exponential cooldown backoff so queue admission is throttled for this instance
        if (this.cooldownBaseMs > 0) {
          const exponent = Math.max(0, instance.consecutiveFailures - 1);
          const cooldownMs = Math.min(this.cooldownMaxMs, this.cooldownBaseMs * Math.pow(2, exponent));
          instance.metrics.cooldownUntil = Date.now() + cooldownMs;
          this.scheduleInstanceWakeup(instance, cooldownMs, true);
        }

        errors.push({
          instanceId: instance.config.id,
          url: instance.config.url,
          error: errMsg,
        });

        const remainingCandidates = this.selectCandidates(role, options).filter(
          (c) => !attemptedIds.has(c.config.id)
        );
        const nextCandidate = remainingCandidates[0];

        this.recordLog({
          level: nextCandidate ? "warn" : "error",
          event: nextCandidate ? "failover" : "request_failed",
          instanceId: instance.config.id,
          instanceName: instance.config.name,
          url: instance.config.url,
          role,
          message: errMsg,
          latencyMs: latency,
          failoverToInstanceId: nextCandidate?.config.id,
        });

        if (circuitJustOpened) {
          this.recordLog({
            level: "error",
            event: "circuit_open",
            instanceId: instance.config.id,
            instanceName: instance.config.name,
            url: instance.config.url,
            role,
            message: `Circuit breaker opened after ${instance.consecutiveFailures} consecutive failures: ${errMsg}`,
            latencyMs: latency,
          });
        }

        console.error(
          `[lmstudio-pool] Instance '${instance.config.id}' (${instance.config.url}) failed: ${errMsg}. Trying next instance...`
        );
      } finally {
        instance.metrics.inFlightRequests = Math.max(0, instance.metrics.inFlightRequests - 1);
        this.drainQueue();
        this.emitChange();
      }
    }

    // If all attempted candidates failed:
    const errorDetails = errors.map((e) => `• ${e.instanceId} (${e.url}): ${e.error}`).join("\n");
    const lastError = errors[errors.length - 1];
    const lastInstance = lastError ? this.instances.get(lastError.instanceId) : undefined;
    this.recordLog({
      level: "error",
      event: "all_offline",
      instanceId: lastInstance?.config.id ?? "pool",
      instanceName: lastInstance?.config.name,
      url: lastInstance?.config.url ?? "pool",
      role,
      message: `All ${attemptedIds.size} instance(s) failed for role '${role}'. Remote LLM fallback triggered.`,
    });
    this.emitChange();

    throw new AllInstancesUnavailableError(
      this.getPoolReport(),
      `All ${attemptedIds.size} LM Studio instances failed for role '${role}':\n${errorDetails}`
    );
  }

  /**
   * Health-check a single instance and update its metadata/liveness.
   * Deliberately does NOT overwrite real inference EMA latency or bypass an active failure cooldown.
   */
  public async checkInstanceHealth(id: string): Promise<void> {
    const instance = this.instances.get(id);
    if (!instance) return;

    const previousHealth = instance.health;
    const previousError = instance.metrics.lastError;

    try {
      const health = await instance.client.checkHealth();
      const now = Date.now();
      instance.metrics.lastCheckedAt = now;
      instance.metrics.pingLatencyMs = health.latencyMs;

      // Only use ping latency as fallback when no real inference latency has been measured yet
      if (instance.metrics.inferenceLatencyMs === undefined) {
        instance.metrics.latencyMs = health.latencyMs;
      }

      if (health.status === "ONLINE") {
        instance.metrics.loadedModels = health.modelNames;
        if (instance.config.maxContextTokens !== undefined) {
          instance.metrics.contextMaxTokens = instance.config.maxContextTokens;
        } else if (health.contextMaxTokens !== undefined) {
          instance.metrics.contextMaxTokens = health.contextMaxTokens;
        }
        if (health.modelMaxContextTokens !== undefined) {
          instance.metrics.modelMaxContextTokens = health.modelMaxContextTokens;
        }

        // Respect active inference failure cooldown: /v1/models ping must not reset circuit breaker early
        if (this.isInCooldown(instance, now)) {
          return;
        }

        if (previousHealth === "OFFLINE" || previousHealth === "DEGRADED") {
          if (!instance.pendingInferenceRecovery) {
            instance.health = "ONLINE";
            instance.consecutiveFailures = 0;
            instance.metrics.consecutiveSuccesses = 0;
            instance.metrics.lastError = undefined;
            instance.metrics.lastErrorAt = undefined;
            this.recordLog({
              level: "info",
              event: "recovered",
              instanceId: instance.config.id,
              instanceName: instance.config.name,
              url: instance.config.url,
              message: `Health check reachable (${health.activeModelsCount} model(s) loaded) with no pending inference failure; marked ONLINE.`,
              latencyMs: health.latencyMs,
            });
          } else {
            instance.health = "HALF_OPEN";
            instance.metrics.consecutiveSuccesses = 0;
            this.recordLog({
              level: "info",
              event: "recovered",
              instanceId: instance.config.id,
              instanceName: instance.config.name,
              url: instance.config.url,
              message: `Health check reachable (${health.activeModelsCount} model(s) loaded); entering HALF_OPEN progressive recovery.`,
              latencyMs: health.latencyMs,
            });
          }
        } else if (previousHealth === "UNKNOWN") {
          instance.health = "ONLINE";
          instance.pendingInferenceRecovery = false;
          instance.consecutiveFailures = 0;
          instance.metrics.lastError = undefined;
          instance.metrics.lastErrorAt = undefined;
        }
        // If already ONLINE or HALF_OPEN, keep current state (HALF_OPEN requires inference successes to promote)

        this.drainQueue();
      } else {
        const errMsg = health.error || "Health check failed (instance unreachable)";
        instance.consecutiveFailures++;
        instance.metrics.consecutiveSuccesses = 0;
        instance.metrics.lastError = errMsg;
        instance.metrics.lastErrorAt = now;
        if (instance.consecutiveFailures >= this.config.maxConsecutiveFailures) {
          instance.health = "OFFLINE";
        } else {
          instance.health = "DEGRADED";
        }

        if (previousHealth !== "OFFLINE" || previousError !== errMsg) {
          this.recordLog({
            level: instance.health === "OFFLINE" ? "error" : "warn",
            event: "health_check_failed",
            instanceId: instance.config.id,
            instanceName: instance.config.name,
            url: instance.config.url,
            message: errMsg,
            latencyMs: health.latencyMs,
          });
        }
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      instance.metrics.lastCheckedAt = Date.now();
      instance.consecutiveFailures++;
      instance.metrics.consecutiveSuccesses = 0;
      instance.health = "OFFLINE";
      instance.metrics.lastError = errMsg;
      instance.metrics.lastErrorAt = Date.now();

      if (previousHealth !== "OFFLINE" || previousError !== errMsg) {
        this.recordLog({
          level: "error",
          event: "health_check_failed",
          instanceId: instance.config.id,
          instanceName: instance.config.name,
          url: instance.config.url,
          message: errMsg,
        });
      }
    }
  }

  /**
   * Check all instances in parallel
   */
  public async forceCheckAll(): Promise<PoolStatusReport> {
    const tasks = Array.from(this.instances.keys()).map((id) => this.checkInstanceHealth(id));
    await Promise.allSettled(tasks);
    this.emitChange();
    return this.getPoolReport();
  }

  public startHealthCheck(): void {
    if (this.healthIntervalTimer || this.isDestroyed) return;

    // Run first check right away in background
    void this.forceCheckAll();

    this.healthIntervalTimer = setInterval(() => {
      void this.forceCheckAll();
    }, this.config.healthCheckIntervalMs);

    if (this.healthIntervalTimer.unref) {
      this.healthIntervalTimer.unref();
    }
  }

  public stopHealthCheck(): void {
    if (this.healthIntervalTimer) {
      clearInterval(this.healthIntervalTimer);
      this.healthIntervalTimer = null;
    }
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.stopHealthCheck();

    for (const timer of this.instanceTimers.values()) {
      clearTimeout(timer);
    }
    this.instanceTimers.clear();

    while (this.waitQueue.length > 0) {
      const waiter = this.waitQueue.shift();
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("PoolManager destroyed while request was queued."));
      }
    }

    this.instances.clear();
    this.removeAllListeners();
  }

  private emitChange(): void {
    if (!this.isDestroyed) {
      this.emit("stateChanged", this.getPoolReport());
    }
  }
}
