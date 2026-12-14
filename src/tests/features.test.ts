/**
 * [AI-GENERATED FILE]
 * This test suite was generated with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Tests for Context Window Tracking (used/max), Failover/Error Logs, and Instance Persistence.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { parseCliAndEnvConfig } from "../config.js";
import { DaemonServer } from "../daemon-server.js";
import { LmStudioClient } from "../lmstudio-client.js";
import {
  loadPersistedInstances,
  removePersistedInstance,
  savePersistedInstance,
} from "../persistence.js";
import { AllInstancesUnavailableError, PoolManager } from "../pool-manager.js";
import { McpServer } from "../server.js";
import { executeTool } from "../tools.js";

function makeTempPersistFile(): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lmstudio-persist-test-"));
  return { dir, file: path.join(dir, "instances.json") };
}

test("Persistence store saves, reloads, updates, and removes instances atomically", () => {
  const { dir, file } = makeTempPersistFile();
  try {
    assert.deepEqual(loadPersistedInstances(file), []);

    savePersistedInstance(
      { id: "gpu-lan", name: "RTX 3070", url: "http://192.168.0.108:11434/", roles: ["all"], priority: 2 },
      file
    );

    const loaded = loadPersistedInstances(file);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0]?.id, "gpu-lan");
    assert.equal(loaded[0]?.url, "http://192.168.0.108:11434");
    assert.equal(loaded[0]?.persisted, true);

    // Simulate reboot: fresh config load merges persisted instance
    const rebootConfig = parseCliAndEnvConfig(["--persist-file", file]);
    assert.equal(rebootConfig.instances.length, 1);
    assert.equal(rebootConfig.instances[0]?.id, "gpu-lan");
    assert.equal(rebootConfig.instances[0]?.persisted, true);

    const removed = removePersistedInstance("gpu-lan", file);
    assert.equal(removed, true);
    assert.deepEqual(loadPersistedInstances(file), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("DaemonServer POST /api/instances persists when persist=true and cleans up on DELETE", async () => {
  const { dir, file } = makeTempPersistFile();
  const testPort = 19125;

  const config = parseCliAndEnvConfig([
    "--daemon-port",
    String(testPort),
    "--instances",
    "http://127.0.0.1:1234",
    "--persist-file",
    file,
    "--timeout",
    "150",
  ]);
  const pool = new PoolManager(config);
  const mcpServer = new McpServer(pool);
  const daemon = new DaemonServer(testPort, pool, mcpServer);
  await daemon.start();

  try {
    // 1. Add persisted instance
    const resPersist = await fetch(`http://127.0.0.1:${testPort}/api/instances`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "persisted-gpu",
        name: "Permanent Node",
        url: "http://192.168.0.99:1234",
        roles: ["chat"],
        persist: true,
        maxContextTokens: 32768,
      }),
    });
    assert.equal(resPersist.status, 201);
    assert.equal(loadPersistedInstances(file).length, 1);
    assert.equal(loadPersistedInstances(file)[0]?.id, "persisted-gpu");
    assert.equal(loadPersistedInstances(file)[0]?.maxContextTokens, 32768);

    // 2. Add ephemeral instance (persist: false)
    const resTemp = await fetch(`http://127.0.0.1:${testPort}/api/instances`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "temp-gpu",
        url: "http://192.168.0.98:1234",
        roles: ["all"],
        persist: false,
      }),
    });
    assert.equal(resTemp.status, 201);
    assert.equal(loadPersistedInstances(file).length, 1);

    // 3. Delete persisted instance -> removed from disk as well
    const delRes = await fetch(`http://127.0.0.1:${testPort}/api/instances/persisted-gpu`, {
      method: "DELETE",
    });
    assert.equal(delRes.status, 200);
    assert.equal(loadPersistedInstances(file).length, 0);

    // 4. Verify /api/logs GET and DELETE
    const logsRes = await fetch(`http://127.0.0.1:${testPort}/api/logs`);
    assert.equal(logsRes.status, 200);
    const logsBody = (await logsRes.json()) as { logs: unknown[] };
    assert.ok(Array.isArray(logsBody.logs));

    const clearRes = await fetch(`http://127.0.0.1:${testPort}/api/logs`, { method: "DELETE" });
    assert.equal(clearRes.status, 200);
    assert.equal(pool.getLogs().length, 0);
  } finally {
    await daemon.stop();
    pool.destroy();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PoolManager records structured failover and all_offline logs", async () => {
  const { dir, file } = makeTempPersistFile();
  const config = parseCliAndEnvConfig([
    "--instances",
    "http://10.0.0.1:1234,http://10.0.0.2:1234",
    "--persist-file",
    file,
  ]);
  const pool = new PoolManager(config);

  try {
    // 1. Partial failure -> failover
    await pool.executeWithFailover("chat", async (_client, inst) => {
      if (inst.config.id === "instance-1") {
        throw new Error("ECONNREFUSED 10.0.0.1:1234");
      }
      return "ok";
    });

    const logsAfterFailover = pool.getLogs();
    assert.equal(logsAfterFailover.length, 2);
    assert.equal(logsAfterFailover[0]?.event, "failover_succeeded");
    assert.equal(logsAfterFailover[0]?.instanceId, "instance-2");
    assert.ok(logsAfterFailover[0]?.message.includes("instance-1"));
    assert.equal(logsAfterFailover[1]?.event, "failover");
    assert.equal(logsAfterFailover[1]?.instanceId, "instance-1");
    assert.equal(logsAfterFailover[1]?.failoverToInstanceId, "instance-2");
    assert.ok(logsAfterFailover[1]?.message.includes("ECONNREFUSED"));
    assert.ok(pool.getInstance("instance-1")?.metrics.lastError?.includes("ECONNREFUSED"));

    // 2. Total failure -> all_offline
    await assert.rejects(
      async () => {
        await pool.executeWithFailover("chat", async () => {
          throw new Error("Timeout after 60000ms");
        });
      },
      (err: unknown) => err instanceof AllInstancesUnavailableError
    );

    const report = pool.getPoolReport();
    assert.ok(report.recentLogs.some((l) => l.event === "all_offline"));

    pool.clearLogs();
    assert.equal(pool.getLogs().length, 0);
  } finally {
    pool.destroy();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("LmStudioClient detects context max tokens from LM Studio (/api/v0/models) and Ollama (/api/ps)", async () => {
  // Mock LM Studio server
  const lmServer = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/v1/models") {
      res.end(JSON.stringify({ data: [{ id: "qwen2.5-coder-7b", object: "model" }] }));
      return;
    }
    if (req.url === "/api/v0/models") {
      res.end(
        JSON.stringify({
          data: [
            {
              id: "qwen2.5-coder-7b",
              state: "loaded",
              loaded_context_length: 32768,
              max_context_length: 131072,
            },
          ],
        })
      );
      return;
    }
    res.end("{}");
  });

  // Mock Ollama server
  const ollamaServer = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "gemma-4:latest", object: "model" }] }));
      return;
    }
    if (req.url === "/api/ps") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ models: [{ name: "gemma-4:latest", context_length: 16384 }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => lmServer.listen(0, "127.0.0.1", resolve));
  await new Promise<void>((resolve) => ollamaServer.listen(0, "127.0.0.1", resolve));

  const lmPort = (lmServer.address() as { port: number }).port;
  const ollamaPort = (ollamaServer.address() as { port: number }).port;
  const { dir, file } = makeTempPersistFile();

  try {
    const lmClient = new LmStudioClient(
      parseCliAndEnvConfig(["--url", `http://127.0.0.1:${lmPort}`, "--persist-file", file])
    );
    const lmHealth = await lmClient.checkHealth();
    assert.equal(lmHealth.status, "ONLINE");
    assert.equal(lmHealth.contextMaxTokens, 32768);
    assert.equal(lmHealth.modelMaxContextTokens, 131072);

    const ollamaClient = new LmStudioClient(
      parseCliAndEnvConfig(["--url", `http://127.0.0.1:${ollamaPort}`, "--persist-file", file])
    );
    const ollamaHealth = await ollamaClient.checkHealth();
    assert.equal(ollamaHealth.status, "ONLINE");
    assert.equal(ollamaHealth.contextMaxTokens, 16384);

    // Verify PoolManager + lmstudio_health reports Context: used / max
    const pool = new PoolManager(
      parseCliAndEnvConfig([
        "--instances",
        `http://127.0.0.1:${lmPort}`,
        "--persist-file",
        file,
      ])
    );
    try {
      await pool.forceCheckAll();
      pool.recordContextUsage("instance-1", 4096);
      const healthToolRes = await executeTool(pool, "lmstudio_health", {});
      assert.ok(healthToolRes.content[0]?.text.includes("Context: 4096 / 32768 tokens"));
    } finally {
      pool.destroy();
    }
  } finally {
    await new Promise<void>((resolve) => lmServer.close(() => resolve()));
    await new Promise<void>((resolve) => ollamaServer.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Bearer apiKey authentication is sent to backend and redacted in pool reports", async () => {
  const expectedSecret = "test-secret-bearer-token-1234";
  let seenAuthHeader: string | undefined;

  const authServer = http.createServer((req, res) => {
    seenAuthHeader = req.headers.authorization;
    if (req.headers.authorization !== `Bearer ${expectedSecret}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    if (req.url === "/inference/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: [{ id: "qwen4-35b-a3b", context_length: 131072 }],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => authServer.listen(0, "127.0.0.1", resolve));
  const port = (authServer.address() as { port: number }).port;
  const { dir, file } = makeTempPersistFile();

  try {
    const instancesJson = JSON.stringify([
      {
        id: "magnitude-rtx3070",
        name: "PCRTX3070 Magnitude",
        url: `http://127.0.0.1:${port}/inference`,
        apiKey: expectedSecret,
        roles: ["all"],
        priority: 10,
      },
    ]);
    const cfg = parseCliAndEnvConfig(["--instances", instancesJson, "--persist-file", file]);
    const pool = new PoolManager(cfg);
    try {
      const report = await pool.forceCheckAll();
      assert.equal(seenAuthHeader, `Bearer ${expectedSecret}`);
      assert.equal(report.activeCount, 1);
      assert.equal(report.instances[0]?.health, "ONLINE");
      assert.equal(report.instances[0]?.metrics.contextMaxTokens, 131072);
      assert.equal(report.instances[0]?.config.apiKey, undefined);
      assert.ok(!JSON.stringify(report).includes(expectedSecret));
    } finally {
      pool.destroy();
    }
  } finally {
    await new Promise<void>((resolve) => authServer.close(() => resolve()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
