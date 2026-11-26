import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { buildCanonicalCachePayload } from "@novacloud/shared-contracts";
import { getEnv } from "../config/env.js";

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

export class AnalyticsCacheManager {
  private redis: Redis | null = null;
  private redisAvailable = false;
  private readonly memoryFallback = new Map<string, MemoryEntry>();
  private readonly ttlSeconds: number;

  constructor() {
    const env = getEnv();
    this.ttlSeconds = env.CACHE_TTL_SECONDS;
  }

  async init(): Promise<void> {
    const env = getEnv();
    try {
      const client = new Redis(env.REDIS_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 1200,
        retryStrategy: () => null,
      });
      client.on("error", () => {
        this.redisAvailable = false;
      });
      await client.connect();
      await client.ping();
      this.redis = client;
      this.redisAvailable = true;
      console.log("[cache] Connected to Redis cache layer.");
    } catch {
      this.redisAvailable = false;
      if (this.redis) {
        this.redis.disconnect();
        this.redis = null;
      }
      console.log(
        "[cache] Redis unreachable — using in-process TTL cache with identical SHA-256 + dataset_version key strategy."
      );
    }
  }

  buildKey(
    namespace: string,
    datasetVersion: string,
    params: Record<string, unknown>
  ): string {
    const canonical = buildCanonicalCachePayload(namespace, datasetVersion, params);
    const hash = createHash("sha256").update(canonical).digest("hex");
    return `novacloud:bi:${datasetVersion}:${namespace}:${hash}`;
  }

  async getOrSet<T>(
    namespace: string,
    datasetVersion: string,
    params: Record<string, unknown>,
    loader: () => Promise<T>
  ): Promise<{ data: T; cacheHit: boolean; cacheKey: string }> {
    const key = this.buildKey(namespace, datasetVersion, params);

    // 1. Attempt read
    const cachedRaw = await this.getRaw(key);
    if (cachedRaw !== null) {
      return {
        data: JSON.parse(cachedRaw) as T,
        cacheHit: true,
        cacheKey: key,
      };
    }

    // 2. Compute & store
    const data = await loader();
    await this.setRaw(key, JSON.stringify(data));
    return {
      data,
      cacheHit: false,
      cacheKey: key,
    };
  }

  private async getRaw(key: string): Promise<string | null> {
    if (this.redisAvailable && this.redis) {
      try {
        return await this.redis.get(key);
      } catch {
        this.redisAvailable = false;
      }
    }

    const entry = this.memoryFallback.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryFallback.delete(key);
      return null;
    }
    return entry.value;
  }

  private async setRaw(key: string, value: string): Promise<void> {
    if (this.redisAvailable && this.redis) {
      try {
        await this.redis.set(key, value, "EX", this.ttlSeconds);
        return;
      } catch {
        this.redisAvailable = false;
      }
    }

    // Cap in-memory fallback at 500 entries to stay bounded
    if (this.memoryFallback.size >= 500) {
      const oldestKey = this.memoryFallback.keys().next().value;
      if (oldestKey) this.memoryFallback.delete(oldestKey);
    }
    this.memoryFallback.set(key, {
      value,
      expiresAt: Date.now() + this.ttlSeconds * 1000,
    });
  }

  async close(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
    }
    this.memoryFallback.clear();
  }
}
