#!/usr/bin/env node
/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Entry Point for LM Studio MCP Load Tester Web Application
 */

import { LoadTesterServer } from "./server.js";

const PORT = process.env.LOAD_TESTER_PORT ? parseInt(process.env.LOAD_TESTER_PORT, 10) : 9125;
const DEFAULT_TARGET_URL = process.env.TARGET_CONNECTOR_URL || "http://127.0.0.1:9123";

async function main(): Promise<void> {
  const server = new LoadTesterServer(PORT, DEFAULT_TARGET_URL);
  await server.start();

  console.log(`\n========================================================`);
  console.log(`  ⚡ LM Studio MCP Load Tester v1.0.0`);
  console.log(`  📊 Web UI Dashboard:  http://127.0.0.1:${PORT}/`);
  console.log(`  🎯 Default Target:    ${DEFAULT_TARGET_URL}`);
  console.log(`========================================================\n`);

  const shutdown = async () => {
    console.log("\n[mcp-load-tester] Shutting down...");
    await server.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((err) => {
  console.error("[mcp-load-tester] Fatal error:", err);
  process.exit(1);
});
