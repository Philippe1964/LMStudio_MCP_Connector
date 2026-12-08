/**
 * [AI-GENERATED FILE]
 * This test suite was generated with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Unit & Integration Tests for MCP Load Tester Engine and Diagnostics
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  analyzeLoadTestRun,
  computeBalanceScore,
  computeLatencyStats,
} from "../diagnostics.js";
import { LoadTesterServer } from "../server.js";

test("computeLatencyStats calculates percentiles accurately", () => {
  const stats = computeLatencyStats([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  assert.equal(stats.min, 100);
  assert.equal(stats.max, 1000);
  assert.equal(stats.avg, 550);
  assert.equal(stats.p50, 550);
  assert.equal(stats.p90, 910);
  assert.equal(stats.p99, 991);
});

test("computeBalanceScore returns 100% for even split and lower for skewed split", () => {
  const even = computeBalanceScore([
    { instanceId: "a", instanceName: "A", url: "http://a", health: "ONLINE", deltaSuccess: 10, deltaErrors: 0, deltaTotal: 10, sharePercent: 50, latencyMs: 10 },
    { instanceId: "b", instanceName: "B", url: "http://b", health: "ONLINE", deltaSuccess: 10, deltaErrors: 0, deltaTotal: 10, sharePercent: 50, latencyMs: 10 },
  ]);
  assert.equal(even, 100);

  const skewed = computeBalanceScore([
    { instanceId: "a", instanceName: "A", url: "http://a", health: "ONLINE", deltaSuccess: 19, deltaErrors: 0, deltaTotal: 19, sharePercent: 95, latencyMs: 10 },
    { instanceId: "b", instanceName: "B", url: "http://b", health: "ONLINE", deltaSuccess: 1, deltaErrors: 0, deltaTotal: 1, sharePercent: 5, latencyMs: 10 },
  ]);
  assert.ok(skewed !== null && skewed < 60);
});

test("analyzeLoadTestRun detects remote fallback, skew, timeouts, and context pressure", () => {
  const findings = analyzeLoadTestRun(
    {
      completedRequests: 20,
      successfulRequests: 14,
      failedRequests: 6,
      timeoutCount: 3,
      remoteFallbackCount: 2,
      latency: { min: 100, avg: 800, p50: 400, p90: 1800, p95: 2200, p99: 3500, max: 4000 },
      balanceScore: 55,
      config: null,
    },
    [
      {
        instanceId: "gpu-1",
        instanceName: "GPU 1",
        url: "http://gpu1",
        health: "ONLINE",
        deltaSuccess: 18,
        deltaErrors: 0,
        deltaTotal: 18,
        sharePercent: 90,
        latencyMs: 200,
        contextUsedTokens: 3800,
        contextMaxTokens: 4096,
      },
      {
        instanceId: "gpu-2",
        instanceName: "GPU 2",
        url: "http://gpu2",
        health: "ONLINE",
        deltaSuccess: 2,
        deltaErrors: 0,
        deltaTotal: 2,
        sharePercent: 10,
        latencyMs: 500,
      },
    ],
    [
      {
        id: "l1",
        timestamp: new Date().toISOString(),
        level: "warn",
        event: "failover",
        instanceId: "gpu-2",
        url: "http://gpu2",
        message: "Connection reset",
      },
    ]
  );

  const categories = findings.map((f) => f.category);
  assert.ok(categories.includes("Availability"));
  assert.ok(categories.includes("Reliability"));
  assert.ok(categories.includes("Saturation"));
  assert.ok(categories.includes("Failover"));
  assert.ok(categories.includes("Load Balancing"));
  assert.ok(categories.includes("Context Window"));
  assert.ok(categories.includes("Latency"));
});

test("LoadTesterServer runs an end-to-end load test against a mock MCP connector", async () => {
  let reqCountA = 0;
  let reqCountB = 0;

  const mockConnector = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/api/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          instances: [
            {
              config: { id: "node-a", name: "Node A", url: "http://node-a", roles: ["all"] },
              health: "ONLINE",
              metrics: { totalRequests: reqCountA, failedRequests: 0, inFlightRequests: 0, latencyMs: 12, loadedModels: ["m1"], contextUsedTokens: 64, contextMaxTokens: 4096 },
            },
            {
              config: { id: "node-b", name: "Node B", url: "http://node-b", roles: ["all"] },
              health: "ONLINE",
              metrics: { totalRequests: reqCountB, failedRequests: 0, inFlightRequests: 0, latencyMs: 15, loadedModels: ["m1"], contextUsedTokens: 64, contextMaxTokens: 4096 },
            },
          ],
          activeCount: 2,
          totalCount: 2,
          allOffline: false,
          recentLogs: [],
        })
      );
      return;
    }

    if (req.method === "POST" && req.url === "/mcp") {
      // Alternate between node A and node B
      if (reqCountA <= reqCountB) reqCountA++;
      else reqCountB++;

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          result: {
            content: [{ type: "text", text: "OK\n\n[Tokens: 10 prompt + 5 completion = 15 total | Model: m1]" }],
          },
        })
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => mockConnector.listen(0, "127.0.0.1", resolve));
  const connectorPort = (mockConnector.address() as { port: number }).port;
  const testerPort = 19135;
  const server = new LoadTesterServer(testerPort, `http://127.0.0.1:${connectorPort}`);
  await server.start();

  try {
    // Verify HTML UI
    const uiRes = await fetch(`http://127.0.0.1:${testerPort}/`);
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.ok(html.includes("MCP Load Tester"));

    // Start 6 requests with concurrency 2
    const startRes = await fetch(`http://127.0.0.1:${testerPort}/api/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUrl: `http://127.0.0.1:${connectorPort}`,
        tool: "lmstudio_chat",
        mode: "requests",
        concurrency: 2,
        totalRequests: 6,
      }),
    });
    assert.equal(startRes.status, 202);

    // Wait for completion
    let finalState = server.getEngine().getState();
    for (let i = 0; i < 40 && finalState.status === "running"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      finalState = server.getEngine().getState();
    }

    assert.equal(finalState.status, "completed");
    assert.equal(finalState.completedRequests, 6);
    assert.equal(finalState.successfulRequests, 6);
    assert.equal(finalState.failedRequests, 0);
    assert.equal(finalState.totalTokensGenerated, 90);
    assert.equal(finalState.balanceScore, 100);
    assert.equal(finalState.diagnostics[0]?.category, "Healthy");
  } finally {
    await server.stop();
    await new Promise<void>((resolve) => mockConnector.close(() => resolve()));
  }
});
