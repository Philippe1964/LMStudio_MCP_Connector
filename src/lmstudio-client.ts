/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 * Verified and validated by automated strict Quality Gate (TypeScript strict, test suites).
 *
 * LM Studio REST API Client (OpenAI compatible)
 */

import type {
  HealthCheckResult,
  LmStudioChatPayload,
  LmStudioChatResponse,
  LmStudioEmbeddingPayload,
  LmStudioEmbeddingResponse,
  LmStudioModelsResponse,
} from "./types.js";
import type { ServerConfig } from "./config.js";

export class LmStudioClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string | undefined;
  private readonly timeoutMs: number;
  private readonly fallbackChatModel: string;
  private readonly fallbackEmbedModel: string;

  constructor(config: ServerConfig) {
    this.baseUrl = config.baseUrl;
    this.apiKey = config.apiKey && config.apiKey.trim().length > 0 ? config.apiKey.trim() : undefined;
    this.timeoutMs = config.timeoutMs;
    this.fallbackChatModel = config.fallbackChatModel;
    this.fallbackEmbedModel = config.fallbackEmbedModel;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public getApiKey(): string | undefined {
    return this.apiKey;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (this.apiKey) {
      headers["Authorization"] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  public async request<T>(endpoint: string, method: "GET" | "POST" = "GET", body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers = this.buildHeaders();

    const options: RequestInit = {
      method,
      headers,
      signal: controller.signal,
    };

    if (body !== undefined) {
      options.body = JSON.stringify(body);
    }

    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(
          `LM Studio HTTP ${response.status} (${response.statusText}) at ${endpoint}: ${errorText}`
        );
      }
      return (await response.json()) as T;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`LM Studio request timed out after ${this.timeoutMs}ms at ${url}`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  public async listModels(): Promise<LmStudioModelsResponse> {
    return this.request<LmStudioModelsResponse>("/v1/models", "GET");
  }

  public async getDefaultModel(type: "chat" | "embedding" = "chat"): Promise<string> {
    try {
      const modelsData = await this.listModels();
      const models = modelsData.data || [];

      if (type === "embedding") {
        const embedModel = models.find(
          (m) => m.id && (m.id.toLowerCase().includes("embed") || m.id.toLowerCase().includes("nomic"))
        );
        if (embedModel) return embedModel.id;
      } else {
        const chatModel = models.find((m) => m.id && !m.id.toLowerCase().includes("embed"));
        if (chatModel) return chatModel.id;
      }

      if (models.length > 0 && models[0]?.id) {
        return models[0].id;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[lmstudio-mcp] Failed to auto-detect model: ${msg}`);
    }

    return type === "embedding" ? this.fallbackEmbedModel : this.fallbackChatModel;
  }

  public async chatCompletion(payload: LmStudioChatPayload): Promise<LmStudioChatResponse> {
    return this.request<LmStudioChatResponse>("/v1/chat/completions", "POST", payload);
  }

  public async generateEmbedding(payload: LmStudioEmbeddingPayload): Promise<LmStudioEmbeddingResponse> {
    return this.request<LmStudioEmbeddingResponse>("/v1/embeddings", "POST", payload);
  }

  private async probeJson<T>(
    endpoint: string,
    method: "GET" | "POST" = "GET",
    body?: unknown,
    probeTimeoutMs = 2500
  ): Promise<T | null> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const effectiveTimeout = Math.min(this.timeoutMs, probeTimeoutMs);
    const timeoutId = setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      const options: RequestInit = {
        method,
        headers: this.buildHeaders(),
        signal: controller.signal,
      };
      if (body !== undefined) {
        options.body = JSON.stringify(body);
      }
      const response = await fetch(url, options);
      if (!response.ok) return null;
      return (await response.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Attempts to detect both the active loaded context window (in VRAM) and the model's
   * architecture maximum context window across LM Studio (/api/v0/models), Ollama (/api/ps & /api/show),
   * and OpenAI /v1/models metadata.
   */
  public async detectContextInfo(modelsData?: LmStudioModelsResponse): Promise<{
    contextMaxTokens?: number | undefined;
    modelMaxContextTokens?: number | undefined;
  }> {
    const models = modelsData?.data || [];
    const primaryModelId =
      models.find((m) => m.id && !m.id.toLowerCase().includes("embed"))?.id || models[0]?.id;

    let activeCtx: number | undefined;
    let modelMaxCtx: number | undefined;

    // 1. Check OpenAI /v1/models metadata if directly exposed
    for (const m of models) {
      const candidate = m.context_length ?? m.max_context_length;
      if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
        modelMaxCtx = Math.floor(candidate);
        break;
      }
    }

    // 2. Try LM Studio native API (/api/v0/models)
    const lmStudioNative = await this.probeJson<{
      data?: Array<{
        id?: string;
        state?: string;
        loaded_context_length?: number;
        max_context_length?: number;
      }>;
    }>("/api/v0/models", "GET");

    if (lmStudioNative && Array.isArray(lmStudioNative.data) && lmStudioNative.data.length > 0) {
      const loaded =
        lmStudioNative.data.find((m) => m.state === "loaded" && m.id === primaryModelId) ||
        lmStudioNative.data.find((m) => m.state === "loaded") ||
        lmStudioNative.data.find((m) => m.id === primaryModelId) ||
        lmStudioNative.data[0];

      if (
        typeof loaded?.loaded_context_length === "number" &&
        Number.isFinite(loaded.loaded_context_length) &&
        loaded.loaded_context_length > 0
      ) {
        activeCtx = Math.floor(loaded.loaded_context_length);
      }
      if (
        typeof loaded?.max_context_length === "number" &&
        Number.isFinite(loaded.max_context_length) &&
        loaded.max_context_length > 0
      ) {
        modelMaxCtx = Math.floor(loaded.max_context_length);
      }
      return {
        contextMaxTokens: activeCtx ?? modelMaxCtx,
        modelMaxContextTokens: modelMaxCtx,
      };
    }

    // 3. Try Ollama running processes API (/api/ps) for active VRAM context
    const ollamaPs = await this.probeJson<{
      models?: Array<{
        name?: string;
        model?: string;
        context_length?: number;
      }>;
    }>("/api/ps", "GET");

    if (ollamaPs && Array.isArray(ollamaPs.models) && ollamaPs.models.length > 0) {
      const active =
        ollamaPs.models.find((m) => m.name === primaryModelId || m.model === primaryModelId) ||
        ollamaPs.models[0];
      if (
        typeof active?.context_length === "number" &&
        Number.isFinite(active.context_length) &&
        active.context_length > 0
      ) {
        activeCtx = Math.floor(active.context_length);
      }
    }

    // 4. Query Ollama model info API (POST /api/show) for model max context & num_ctx
    if (primaryModelId) {
      const ollamaShow = await this.probeJson<{
        parameters?: string;
        model_info?: Record<string, unknown>;
      }>("/api/show", "POST", { name: primaryModelId });

      if (ollamaShow) {
        if (activeCtx === undefined && typeof ollamaShow.parameters === "string") {
          const match = ollamaShow.parameters.match(/\bnum_ctx\s+(\d+)/i);
          if (match && match[1]) {
            const parsed = parseInt(match[1], 10);
            if (!Number.isNaN(parsed) && parsed > 0) activeCtx = parsed;
          }
        }
        if (ollamaShow.model_info && typeof ollamaShow.model_info === "object") {
          for (const [key, value] of Object.entries(ollamaShow.model_info)) {
            if (
              key.endsWith(".context_length") &&
              typeof value === "number" &&
              Number.isFinite(value) &&
              value > 0
            ) {
              modelMaxCtx = Math.floor(value);
              break;
            }
          }
        }
      }
    }

    return {
      contextMaxTokens: activeCtx ?? modelMaxCtx,
      modelMaxContextTokens: modelMaxCtx,
    };
  }

  public async detectContextMaxTokens(
    modelsData?: LmStudioModelsResponse
  ): Promise<number | undefined> {
    const info = await this.detectContextInfo(modelsData);
    return info.contextMaxTokens;
  }

  public async checkHealth(): Promise<HealthCheckResult> {
    const startTime = Date.now();
    try {
      const modelsData = await this.listModels();
      const latencyMs = Date.now() - startTime;
      const models = modelsData.data || [];
      const ctxInfo = await this.detectContextInfo(modelsData);
      return {
        status: "ONLINE",
        endpoint: this.baseUrl,
        latencyMs,
        activeModelsCount: models.length,
        modelNames: models.map((m) => m.id),
        contextMaxTokens: ctxInfo.contextMaxTokens,
        modelMaxContextTokens: ctxInfo.modelMaxContextTokens,
      };
    } catch (err: unknown) {
      const latencyMs = Date.now() - startTime;
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        status: "OFFLINE",
        endpoint: this.baseUrl,
        latencyMs,
        activeModelsCount: 0,
        modelNames: [],
        error: errorMsg,
      };
    }
  }
}

