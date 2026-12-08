/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * HTTP & SSE Server for MCP Load Testing Application
 */

import http from "node:http";
import { renderLoadTesterHtml } from "./dashboard.js";
import { LoadEngine } from "./load-engine.js";
import type { LoadTestConfig } from "./types.js";

export class LoadTesterServer {
  private readonly port: number;
  private readonly defaultTargetUrl: string;
  private readonly engine: LoadEngine;
  private server: http.Server | null = null;
  private sseClients = new Set<http.ServerResponse>();

  constructor(port: number, defaultTargetUrl: string, engine = new LoadEngine()) {
    this.port = port;
    this.defaultTargetUrl = defaultTargetUrl;
    this.engine = engine;

    this.engine.on("update", (state) => {
      this.broadcastSse("loadState", state);
    });
  }

  public getEngine(): LoadEngine {
    return this.engine;
  }

  private broadcastSse(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  private parseBody(req: http.IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      let body = "";
      req.on("data", (chunk: Buffer) => {
        body += chunk.toString("utf-8");
        if (body.length > 2 * 1024 * 1024) {
          req.destroy(new Error("Payload too large"));
        }
      });
      req.on("end", () => resolve(body));
      req.on("error", reject);
    });
  }

  private sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
    const json = JSON.stringify(data);
    res.writeHead(statusCode, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(json),
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end(json);
  }

  public async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
        const pathname = url.pathname;
        const method = req.method || "GET";

        if (method === "OPTIONS") {
          res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
          });
          res.end();
          return;
        }

        try {
          if (method === "GET" && pathname === "/") {
            const html = renderLoadTesterHtml(this.defaultTargetUrl);
            res.writeHead(200, {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Length": Buffer.byteLength(html),
            });
            res.end(html);
            return;
          }

          if (method === "GET" && pathname === "/api/health") {
            this.sendJson(res, 200, { status: "ok", runStatus: this.engine.getState().status });
            return;
          }

          if (method === "GET" && pathname === "/api/state") {
            this.sendJson(res, 200, this.engine.getState());
            return;
          }

          if (method === "POST" && pathname === "/api/probe") {
            const raw = await this.parseBody(req);
            const parsed = JSON.parse(raw) as { targetUrl?: string };
            if (!parsed.targetUrl) {
              this.sendJson(res, 400, { error: "Missing targetUrl" });
              return;
            }
            const result = await this.engine.probeTarget(parsed.targetUrl);
            this.sendJson(res, 200, result);
            return;
          }

          if (method === "POST" && pathname === "/api/start") {
            const raw = await this.parseBody(req);
            const parsed = JSON.parse(raw) as Partial<LoadTestConfig>;
            if (!parsed.targetUrl) {
              this.sendJson(res, 400, { error: "Missing required field: targetUrl" });
              return;
            }

            const config: LoadTestConfig = {
              targetUrl: parsed.targetUrl,
              tool: parsed.tool ?? "lmstudio_chat",
              mode: parsed.mode ?? "requests",
              concurrency: parsed.concurrency ?? 4,
              totalRequests: parsed.totalRequests ?? 12,
              durationSeconds: parsed.durationSeconds ?? 30,
              rampUpSeconds: parsed.rampUpSeconds ?? 0,
              thinkTimeMs: parsed.thinkTimeMs ?? 0,
              timeoutMs: parsed.timeoutMs ?? 60000,
              promptTemplate:
                parsed.promptTemplate ||
                "Load test request #{{reqId}}. Reply with a single short sentence.",
              maxTokens: parsed.maxTokens ?? 64,
              temperature: parsed.temperature ?? 0.2,
              model: parsed.model,
            };

            const state = await this.engine.start(config);
            this.sendJson(res, 202, state);
            return;
          }

          if (method === "POST" && pathname === "/api/stop") {
            const state = this.engine.stop();
            this.sendJson(res, 200, state);
            return;
          }

          if (method === "GET" && pathname === "/api/events") {
            res.writeHead(200, {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
              "Access-Control-Allow-Origin": "*",
            });
            res.write(`event: loadState\ndata: ${JSON.stringify(this.engine.getState())}\n\n`);
            this.sseClients.add(res);
            req.on("close", () => {
              this.sseClients.delete(res);
            });
            return;
          }

          this.sendJson(res, 404, { error: "Not Found" });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.sendJson(res, 500, { error: msg });
        }
      });

      this.server.on("error", reject);
      this.server.listen(this.port, () => resolve());
    });
  }

  public async stop(): Promise<void> {
    this.engine.stop();
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();
    if (this.server) {
      return new Promise((resolve) => {
        this.server?.close(() => resolve());
      });
    }
  }
}
