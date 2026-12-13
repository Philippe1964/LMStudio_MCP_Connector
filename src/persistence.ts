/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 * Verified and validated by automated strict Quality Gate (TypeScript strict, test suites).
 *
 * Instance Configuration Persistence Store (Zero-Dependency Atomic JSON File)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { InstanceConfig, InstanceRole } from "./types.js";

const VALID_ROLES = new Set<InstanceRole>(["all", "chat", "embeddings"]);

export function getDefaultPersistFilePath(): string {
  const envPath = process.env.LMSTUDIO_PERSIST_FILE;
  if (envPath && envPath.trim().length > 0) {
    return path.resolve(envPath.trim());
  }
  return path.join(os.homedir(), ".lmstudio-mcp-connector", "instances.json");
}

function sanitizeInstanceConfig(raw: unknown): InstanceConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj["id"] === "string" ? obj["id"].trim() : "";
  const url = typeof obj["url"] === "string" ? obj["url"].trim().replace(/\/+$/, "") : "";
  if (!id || !url) return null;

  const rawRoles = Array.isArray(obj["roles"]) ? obj["roles"] : ["all"];
  const roles = rawRoles.filter(
    (r): r is InstanceRole => typeof r === "string" && VALID_ROLES.has(r as InstanceRole)
  );

  const config: InstanceConfig = {
    id,
    url,
    roles: roles.length > 0 ? roles : ["all"],
    priority: typeof obj["priority"] === "number" && Number.isFinite(obj["priority"]) ? obj["priority"] : 1,
    persisted: true,
  };

  if (typeof obj["name"] === "string" && obj["name"].trim().length > 0) {
    config.name = obj["name"].trim();
  }
  if (typeof obj["apiKey"] === "string" && obj["apiKey"].trim().length > 0) {
    config.apiKey = obj["apiKey"].trim();
  }
  if (
    typeof obj["maxContextTokens"] === "number" &&
    Number.isFinite(obj["maxContextTokens"]) &&
    obj["maxContextTokens"] > 0
  ) {
    config.maxContextTokens = Math.floor(obj["maxContextTokens"]);
  }
  if (
    typeof obj["maxConcurrency"] === "number" &&
    Number.isFinite(obj["maxConcurrency"]) &&
    obj["maxConcurrency"] > 0
  ) {
    config.maxConcurrency = Math.floor(obj["maxConcurrency"]);
  }
  if (typeof obj["equivalenceGroup"] === "string" && obj["equivalenceGroup"].trim().length > 0) {
    config.equivalenceGroup = obj["equivalenceGroup"].trim();
  }

  return config;
}

function writeAtomicJson(filePath: string, instances: InstanceConfig[]): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(instances, null, 2) + "\n";
  fs.writeFileSync(tempPath, payload, "utf-8");
  fs.renameSync(tempPath, filePath);
}

/**
 * Loads persisted instances from disk. Returns an empty array if the file does not exist or is invalid.
 */
export function loadPersistedInstances(filePath: string = getDefaultPersistFilePath()): InstanceConfig[] {
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: InstanceConfig[] = [];
    for (const item of parsed) {
      const sanitized = sanitizeInstanceConfig(item);
      if (sanitized) {
        result.push(sanitized);
      }
    }
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[lmstudio-persistence] Failed to load persisted instances from ${filePath}: ${msg}`);
    return [];
  }
}

/**
 * Adds or updates a persisted instance configuration on disk using atomic write.
 */
export function savePersistedInstance(
  config: InstanceConfig,
  filePath: string = getDefaultPersistFilePath()
): void {
  const existing = loadPersistedInstances(filePath);
  const toSave: InstanceConfig = {
    ...config,
    url: config.url.replace(/\/+$/, ""),
    persisted: true,
  };

  const idx = existing.findIndex((i) => i.id === toSave.id);
  if (idx >= 0) {
    existing[idx] = toSave;
  } else {
    existing.push(toSave);
  }

  writeAtomicJson(filePath, existing);
}

/**
 * Removes an instance from the persisted configuration file if present.
 * Returns true if the instance existed in the file and was removed.
 */
export function removePersistedInstance(
  id: string,
  filePath: string = getDefaultPersistFilePath()
): boolean {
  if (!fs.existsSync(filePath)) {
    return false;
  }
  const existing = loadPersistedInstances(filePath);
  const filtered = existing.filter((i) => i.id !== id);
  if (filtered.length === existing.length) {
    return false;
  }
  writeAtomicJson(filePath, filtered);
  return true;
}
