import Redis from "ioredis";
import { config } from "./config";
import { logger } from "./logger";

export class IdempotencyStore {
  private redis: Redis | null = null;
  private memoryKeys = new Map<string, number>();
  private memoryRetries = new Map<string, number>();

  constructor() {
    if (!config.REDIS_URL) {
      logger.warn("REDIS_URL not set. Using in-memory idempotency store");
      return;
    }

    this.redis = new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    this.redis.connect().catch((error) => {
      logger.warn({ error: String(error) }, "Redis connect failed. Falling back to memory store");
      this.redis = null;
    });
  }

  async claim(key: string, ttlSeconds: number): Promise<boolean> {
    if (this.redis) {
      const result = await this.redis.set(key, "1", "EX", ttlSeconds, "NX");
      return result === "OK";
    }

    const now = Date.now();
    const expiresAt = this.memoryKeys.get(key);
    if (expiresAt && expiresAt > now) {
      return false;
    }
    this.memoryKeys.set(key, now + ttlSeconds * 1000);
    return true;
  }

  async incrementRetry(key: string, ttlSeconds: number): Promise<number> {
    if (this.redis) {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, ttlSeconds);
      }
      return count;
    }

    const current = this.memoryRetries.get(key) ?? 0;
    const next = current + 1;
    this.memoryRetries.set(key, next);
    setTimeout(() => this.memoryRetries.delete(key), ttlSeconds * 1000);
    return next;
  }
}
