/**
 * [AI-GENERATED FILE]
 * This test suite was generated with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { PoolManager, AllInstancesUnavailableError } from "../pool-manager.js";
import { parseCliAndEnvConfig } from "../config.js";

test("PoolManager initializes instances from config", () => {
  const config = parseCliAndEnvConfig([
    "--instances",
    "http://127.0.0.1:1234,http://192.168.1.50:1234",
  ]);
  const pool = new PoolManager(config);
  assert.equal(pool.getInstances().length, 2);

  const report = pool.getPoolReport();
  assert.equal(report.totalCount, 2);
  assert.equal(report.activeCount, 0); // UNKNOWN before check
  pool.destroy();
});

test("PoolManager selectCandidates filters by role and sorts by least-connections", () => {
  const json = JSON.stringify([
    { id: "inst-chat", url: "http://10.0.0.1:1234", roles: ["chat"], priority: 1 },
    { id: "inst-embed", url: "http://10.0.0.2:1234", roles: ["embeddings"], priority: 1 },
    { id: "inst-all-busy", url: "http://10.0.0.3:1234", roles: ["all"], priority: 1 },
    { id: "inst-all-idle", url: "http://10.0.0.4:1234", roles: ["all"], priority: 1 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  const pool = new PoolManager(config);

  const busy = pool.getInstance("inst-all-busy")!;
  const idle = pool.getInstance("inst-all-idle")!;
  busy.metrics.inFlightRequests = 3;
  idle.metrics.inFlightRequests = 0;

  // For chat role: inst-chat, inst-all-idle, inst-all-busy should match. inst-embed should NOT.
  const chatCandidates = pool.selectCandidates("chat");
  const ids = chatCandidates.map((c) => c.config.id);
  assert.ok(ids.includes("inst-chat"));
  assert.ok(ids.includes("inst-all-idle"));
  assert.ok(ids.includes("inst-all-busy"));
  assert.ok(!ids.includes("inst-embed"));

  // Least connections: inst-all-idle (0) should come before inst-all-busy (3)
  assert.ok(ids.indexOf("inst-all-idle") < ids.indexOf("inst-all-busy"));

  pool.destroy();
});

test("PoolManager executeWithFailover falls over to second instance on first error", async () => {
  const config = parseCliAndEnvConfig([
    "--instances",
    "http://10.0.0.1:1234,http://10.0.0.2:1234",
  ]);
  const pool = new PoolManager(config);

  const callOrder: string[] = [];

  const result = await pool.executeWithFailover("chat", async (_client, instance) => {
    callOrder.push(instance.config.id);
    if (instance.config.id === "instance-1") {
      throw new Error("Instance 1 connection refused");
    }
    return "Success from instance 2";
  });

  assert.equal(result, "Success from instance 2");
  assert.deepEqual(callOrder, ["instance-1", "instance-2"]);

  const inst1 = pool.getInstance("instance-1")!;
  const inst2 = pool.getInstance("instance-2")!;
  assert.equal(inst1.metrics.failedRequests, 1);
  assert.equal(inst2.metrics.totalRequests, 1);
  assert.equal(inst2.health, "ONLINE");

  pool.destroy();
});

test("PoolManager executeWithFailover throws AllInstancesUnavailableError when all fail", async () => {
  const config = parseCliAndEnvConfig([
    "--instances",
    "http://10.0.0.1:1234,http://10.0.0.2:1234",
  ]);
  const pool = new PoolManager(config);

  await assert.rejects(
    async () => {
      await pool.executeWithFailover("chat", async (_client, instance) => {
        throw new Error(`Instance ${instance.config.id} offline`);
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof AllInstancesUnavailableError);
      assert.ok(err.message.includes("failed for role 'chat'"));
      assert.ok(err.fallbackDirective.includes("REMOTE FALLBACK REQUIRED"));
      return true;
    }
  );

  pool.destroy();
});

test("PoolManager allows dynamic addition and removal of instances", () => {
  const config = parseCliAndEnvConfig(["--instances", "http://127.0.0.1:1234"]);
  const pool = new PoolManager(config);

  assert.equal(pool.getInstances().length, 1);

  pool.addOrUpdateInstance({
    id: "new-gpu",
    url: "http://192.168.1.77:1234",
    roles: ["chat"],
    priority: 5,
  });

  assert.equal(pool.getInstances().length, 2);
  assert.equal(pool.getInstance("new-gpu")?.config.priority, 5);

  const removed = pool.removeInstance("new-gpu");
  assert.equal(removed, true);
  assert.equal(pool.getInstances().length, 1);

  pool.destroy();
});

test("PoolManager work-stealing queue prevents pile-up on slow instance while fast instance drains backlog", async () => {
  const json = JSON.stringify([
    { id: "slow-gpu", url: "http://10.0.0.1:1234", roles: ["all"], priority: 2, maxConcurrency: 1 },
    { id: "fast-gpu", url: "http://10.0.0.2:1234", roles: ["all"], priority: 1, maxConcurrency: 1 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  config.cooldownBaseMs = 100;
  config.halfOpenPacingMs = 0;

  const pool = new PoolManager(config);
  const slow = pool.getInstance("slow-gpu")!;
  const fast = pool.getInstance("fast-gpu")!;
  slow.health = "ONLINE";
  fast.health = "ONLINE";

  let releaseSlow!: () => void;
  const slowGate = new Promise<void>((resolve) => {
    releaseSlow = resolve;
  });

  const handledBy: Record<string, number> = { "slow-gpu": 0, "fast-gpu": 0 };
  let maxObservedInFlightSlow = 0;
  let maxObservedInFlightFast = 0;
  let sawQueuedRequests = false;

  // Fire 5 concurrent requests:
  // Req 1 goes to slow-gpu (priority 2, stays blocked on slowGate).
  // Req 2 goes to fast-gpu (finishes in 10ms).
  // Req 3, 4, 5 wait in the central pool queue and get stolen by fast-gpu as soon as it finishes!
  const promises = Array.from({ length: 5 }, (_, idx) =>
    pool.executeWithFailover("chat", async (_client, inst) => {
      if (inst.config.id === "slow-gpu") {
        maxObservedInFlightSlow = Math.max(maxObservedInFlightSlow, inst.metrics.inFlightRequests);
        handledBy["slow-gpu"] = (handledBy["slow-gpu"] ?? 0) + 1;
        await slowGate;
        return `req-${idx}:slow`;
      } else {
        maxObservedInFlightFast = Math.max(maxObservedInFlightFast, inst.metrics.inFlightRequests);
        handledBy["fast-gpu"] = (handledBy["fast-gpu"] ?? 0) + 1;
        if (pool.getQueuedCount() > 0) {
          sawQueuedRequests = true;
        }
        await new Promise((r) => setTimeout(r, 12));
        return `req-${idx}:fast`;
      }
    })
  );

  // Wait briefly for fast-gpu to drain the queued requests while slow-gpu is still busy
  await new Promise((r) => setTimeout(r, 120));
  releaseSlow();

  const results = await Promise.all(promises);
  assert.equal(results.length, 5);
  assert.equal(maxObservedInFlightSlow, 1, "slow-gpu must never exceed maxConcurrency=1");
  assert.equal(maxObservedInFlightFast, 1, "fast-gpu must never exceed maxConcurrency=1");
  assert.equal(sawQueuedRequests, true, "overflow requests should wait in central pool queue");
  assert.equal(handledBy["slow-gpu"], 1, "slow-gpu should only have held 1 request");
  assert.equal(handledBy["fast-gpu"], 4, "fast-gpu should have drained all 4 remaining requests");
  assert.equal(pool.getQueuedCount(), 0);

  pool.destroy();
});

test("PoolManager applies exponential cooldown, HALF_OPEN progressive recovery, and protects cooldown from ping health checks", async () => {
  const json = JSON.stringify([
    { id: "flaky-gpu", url: "http://10.0.0.1:1234", roles: ["all"], priority: 2, maxConcurrency: 2 },
    { id: "stable-gpu", url: "http://10.0.0.2:1234", roles: ["all"], priority: 1, maxConcurrency: 2 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  config.cooldownBaseMs = 80;
  config.cooldownMaxMs = 320;
  config.halfOpenPacingMs = 20;

  const pool = new PoolManager(config);
  const flaky = pool.getInstance("flaky-gpu")!;
  const stable = pool.getInstance("stable-gpu")!;
  flaky.health = "ONLINE";
  stable.health = "ONLINE";

  // 1. Trigger a failure on flaky-gpu -> fails over to stable-gpu and puts flaky-gpu in cooldown
  const firstRes = await pool.executeWithFailover("chat", async (_client, inst) => {
    if (inst.config.id === "flaky-gpu") {
      throw new Error("Inference timeout");
    }
    return "from-stable";
  });
  assert.equal(firstRes, "from-stable");
  assert.equal(flaky.health, "DEGRADED");
  assert.equal(pool.isInCooldown(flaky), true);
  assert.equal(pool.getEffectiveMaxConcurrency(flaky), 1, "DEGRADED instance throttled to concurrency 1");

  // 2. While flaky-gpu is in cooldown, a subsequent request must go directly to stable-gpu (never touching flaky-gpu)
  const calledIds: string[] = [];
  await pool.executeWithFailover("chat", async (_client, inst) => {
    calledIds.push(inst.config.id);
    return "ok";
  });
  assert.deepEqual(calledIds, ["stable-gpu"]);

  // 3. Simulate health check returning ONLINE during active cooldown: must NOT reset cooldown or overwrite inference EMA
  flaky.metrics.inferenceLatencyMs = 4500;
  flaky.client.checkHealth = async () => ({
    status: "ONLINE",
    endpoint: flaky.config.url,
    latencyMs: 3,
    activeModelsCount: 1,
    modelNames: ["qwen4"],
  });
  await pool.checkInstanceHealth("flaky-gpu");
  assert.equal(pool.isInCooldown(flaky), true, "ping health check must not bypass active cooldown");
  assert.equal(flaky.metrics.inferenceLatencyMs, 4500, "ping latency must not overwrite inference EMA");
  assert.equal(flaky.metrics.pingLatencyMs, 3);

  // 4. Wait for cooldown to expire -> flaky-gpu transitions to HALF_OPEN with effective maxConcurrency=1
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(pool.isInCooldown(flaky), false);
  assert.equal(flaky.health, "HALF_OPEN");
  assert.equal(pool.getEffectiveMaxConcurrency(flaky), 1);

  pool.destroy();
});

test("PoolManager routes by equivalenceGroup and shares failover within equivalent model groups", () => {
  const json = JSON.stringify([
    { id: "gpu-a", url: "http://10.0.0.1:1234", roles: ["chat"], equivalenceGroup: "tier-fast" },
    { id: "gpu-b", url: "http://10.0.0.2:1234", roles: ["chat"], equivalenceGroup: "tier-fast" },
    { id: "gpu-c", url: "http://10.0.0.3:1234", roles: ["chat"], equivalenceGroup: "tier-heavy" },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  const pool = new PoolManager(config);

  const gpuA = pool.getInstance("gpu-a")!;
  const gpuB = pool.getInstance("gpu-b")!;
  const gpuC = pool.getInstance("gpu-c")!;
  gpuA.health = "ONLINE";
  gpuB.health = "ONLINE";
  gpuC.health = "ONLINE";
  gpuA.metrics.loadedModels = ["qwen3:4b"];
  gpuB.metrics.loadedModels = ["qwen3.5:4b"];
  gpuC.metrics.loadedModels = ["qwen4:35b"];

  // Requesting qwen3:4b should prefer gpu-a AND its equivalenceGroup peer gpu-b before gpu-c
  const candidates = pool.selectCandidates("chat", { requestedModel: "qwen3:4b" });
  assert.deepEqual(
    candidates.map((c) => c.config.id),
    ["gpu-a", "gpu-b", "gpu-c"]
  );

  // Explicit equivalenceGroup filter returns only instances in that group
  const heavyOnly = pool.selectCandidates("chat", { equivalenceGroup: "tier-heavy" });
  assert.deepEqual(
    heavyOnly.map((c) => c.config.id),
    ["gpu-c"]
  );

  pool.destroy();
});

test("PoolManager rotates sequential requests across healthy instances in round-robin order even with different priorities and latencies", async () => {
  const json = JSON.stringify([
    { id: "gpu-high", url: "http://10.0.0.1:1234", roles: ["all"], priority: 2, maxConcurrency: 1 },
    { id: "gpu-low", url: "http://10.0.0.2:1234", roles: ["all"], priority: 1, maxConcurrency: 1 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  const pool = new PoolManager(config);

  const high = pool.getInstance("gpu-high")!;
  const low = pool.getInstance("gpu-low")!;
  high.health = "ONLINE";
  low.health = "ONLINE";
  high.metrics.inferenceLatencyMs = 500;
  low.metrics.inferenceLatencyMs = 2500;

  const sequence: string[] = [];
  for (let i = 0; i < 6; i++) {
    await pool.executeWithFailover("chat", async (_client, inst) => {
      sequence.push(inst.config.id);
      return "ok";
    });
  }

  // Cold start picks higher priority (gpu-high), then strictly rotates across healthy idle machines
  assert.deepEqual(sequence, [
    "gpu-high",
    "gpu-low",
    "gpu-high",
    "gpu-low",
    "gpu-high",
    "gpu-low",
  ]);

  pool.destroy();
});

test("PoolManager promotes cold-boot health-check outages directly to ONLINE once reachable", async () => {
  const json = JSON.stringify([
    { id: "booting-gpu", url: "http://10.0.0.1:1234", roles: ["all"], priority: 2 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  const pool = new PoolManager(config);
  const inst = pool.getInstance("booting-gpu")!;

  let reachable = false;
  inst.client.checkHealth = async () =>
    reachable
      ? {
          status: "ONLINE",
          endpoint: inst.config.url,
          latencyMs: 4,
          activeModelsCount: 1,
          modelNames: ["gemma-4"],
        }
      : {
          status: "OFFLINE",
          endpoint: inst.config.url,
          latencyMs: 10,
          activeModelsCount: 0,
          modelNames: [],
          error: "fetch failed",
        };

  // Fail health checks during boot (0 inference failures)
  await pool.checkInstanceHealth("booting-gpu");
  await pool.checkInstanceHealth("booting-gpu");
  await pool.checkInstanceHealth("booting-gpu");
  assert.equal(inst.health, "OFFLINE");
  assert.equal(inst.consecutiveFailures, 3);
  assert.equal(inst.metrics.lastError, "fetch failed");

  // Backend finishes booting -> must promote directly to ONLINE and clear stale boot error
  reachable = true;
  await pool.checkInstanceHealth("booting-gpu");
  assert.equal(inst.health, "ONLINE");
  assert.equal(inst.consecutiveFailures, 0);
  assert.equal(inst.metrics.lastError, undefined);
  assert.equal(inst.metrics.lastErrorAt, undefined);

  pool.destroy();
});

test("PoolManager probes HALF_OPEN instance after cooldown instead of starving it behind an idle ONLINE peer", async () => {
  const json = JSON.stringify([
    { id: "flaky-gpu", url: "http://10.0.0.1:1234", roles: ["all"], priority: 2, maxConcurrency: 2 },
    { id: "stable-gpu", url: "http://10.0.0.2:1234", roles: ["all"], priority: 1, maxConcurrency: 2 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  config.cooldownBaseMs = 60;
  config.cooldownMaxMs = 240;
  config.halfOpenPacingMs = 0;

  const pool = new PoolManager(config);
  const flaky = pool.getInstance("flaky-gpu")!;
  const stable = pool.getInstance("stable-gpu")!;
  flaky.health = "ONLINE";
  stable.health = "ONLINE";

  // 1. Trigger a real inference failure on flaky-gpu -> fails over to stable-gpu and starts cooldown
  await pool.executeWithFailover("chat", async (_client, inst) => {
    if (inst.config.id === "flaky-gpu") {
      throw new Error("Inference crash");
    }
    return "from-stable";
  });
  assert.equal(flaky.health, "DEGRADED");
  assert.equal(flaky.pendingInferenceRecovery, true);

  // 2. Wait for cooldown expiry -> transitions to HALF_OPEN
  await new Promise((r) => setTimeout(r, 85));
  assert.equal(flaky.health, "HALF_OPEN");

  // 3. Subsequent sequential requests must probe flaky-gpu (even while stable-gpu is ONLINE & idle)
  //    and promote flaky-gpu back to ONLINE after 2 successful probes
  const handledBy: string[] = [];
  for (let i = 0; i < 4; i++) {
    await pool.executeWithFailover("chat", async (_client, inst) => {
      handledBy.push(inst.config.id);
      return "ok";
    });
  }

  assert.ok(
    handledBy.filter((id) => id === "flaky-gpu").length >= 2,
    `expected flaky-gpu to receive at least 2 recovery probes, got: ${handledBy.join(", ")}`
  );
  assert.equal(flaky.health, "ONLINE");
  assert.equal(flaky.pendingInferenceRecovery, false);
  assert.equal(pool.getEffectiveMaxConcurrency(flaky), 2);

  pool.destroy();
});

test("PoolManager records explicit failover_succeeded log when retry succeeds on an already-ONLINE peer", async () => {
  const json = JSON.stringify([
    { id: "gpu-a", url: "http://10.0.0.1:1234", roles: ["chat"], priority: 2 },
    { id: "gpu-b", url: "http://10.0.0.2:1234", roles: ["chat"], priority: 1 },
  ]);
  const config = parseCliAndEnvConfig(["--instances", json]);
  const pool = new PoolManager(config);

  const gpuA = pool.getInstance("gpu-a")!;
  const gpuB = pool.getInstance("gpu-b")!;
  gpuA.health = "ONLINE";
  gpuB.health = "ONLINE";

  const result = await pool.executeWithFailover("chat", async (_client, inst) => {
    if (inst.config.id === "gpu-a") {
      throw new Error("Simulated HTTP 500 on gpu-a");
    }
    return "recovered-on-gpu-b";
  });

  assert.equal(result, "recovered-on-gpu-b");

  const logs = pool.getLogs(10);
  const succeededLog = logs.find((l) => l.event === "failover_succeeded");
  const failoverLog = logs.find((l) => l.event === "failover");

  assert.ok(failoverLog, "expected failover warn log to be recorded");
  assert.equal(failoverLog.instanceId, "gpu-a");
  assert.equal(failoverLog.failoverToInstanceId, "gpu-b");

  assert.ok(succeededLog, "expected explicit failover_succeeded info log to be recorded");
  assert.equal(succeededLog.level, "info");
  assert.equal(succeededLog.instanceId, "gpu-b");
  assert.ok(succeededLog.message.includes("gpu-a"));

  pool.destroy();
});

