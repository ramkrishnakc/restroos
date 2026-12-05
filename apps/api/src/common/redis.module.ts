import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt?: number;
}

export interface RedisHealthInfo {
  mode: 'redis' | 'memory-fallback';
  connected: boolean;
  latencyMs?: number;
  keysCount?: number;
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis | null = null;
  private redisConnected = false;
  private readonly memoryStore = new Map<string, MemoryEntry>();
  private cleanupTimer: NodeJS.Timeout | null = null;

  async onModuleInit(): Promise<void> {
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.memoryStore.entries()) {
        if (entry.expiresAt && entry.expiresAt <= now) {
          this.memoryStore.delete(key);
        }
      }
    }, 60_000);
    this.cleanupTimer.unref?.();

    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      return;
    }

    try {
      const client = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 1500,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => (times <= 2 ? Math.min(times * 250, 1000) : null),
      });

      client.on('ready', () => {
        this.redisConnected = true;
      });
      client.on('end', () => {
        this.redisConnected = false;
      });
      client.on('error', () => {
        this.redisConnected = false;
      });

      await client.connect();
      await client.ping();
      this.client = client;
      this.redisConnected = true;
    } catch {
      this.redisConnected = false;
      try {
        this.client?.disconnect();
      } catch {
        // ignore disconnect failure
      }
      this.client = null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
      this.redisConnected = false;
    }
    this.memoryStore.clear();
  }

  private getMemoryEntry(key: string): string | null {
    const entry = this.memoryStore.get(key);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.memoryStore.delete(key);
      return null;
    }
    return entry.value;
  }

  private setMemoryEntry(key: string, value: string, ttlSeconds?: number): void {
    const expiresAt =
      ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined;
    this.memoryStore.set(key, { value, expiresAt });
  }

  async get(key: string): Promise<string | null> {
    if (this.client && this.redisConnected) {
      try {
        return await this.client.get(key);
      } catch {
        this.redisConnected = false;
      }
    }
    return this.getMemoryEntry(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.client && this.redisConnected) {
      try {
        if (ttlSeconds && ttlSeconds > 0) {
          await this.client.set(key, value, 'EX', Math.ceil(ttlSeconds));
        } else {
          await this.client.set(key, value);
        }
        return;
      } catch {
        this.redisConnected = false;
      }
    }
    this.setMemoryEntry(key, value, ttlSeconds);
  }

  async del(key: string): Promise<void> {
    this.memoryStore.delete(key);
    if (this.client && this.redisConnected) {
      try {
        await this.client.del(key);
      } catch {
        this.redisConnected = false;
      }
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const k of this.memoryStore.keys()) {
      if (k.startsWith(prefix)) {
        this.memoryStore.delete(k);
      }
    }
    if (this.client && this.redisConnected) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.client.scan(
            cursor,
            'MATCH',
            `${prefix}*`,
            'COUNT',
            100
          );
          cursor = nextCursor;
          if (keys.length > 0) {
            await this.client.del(...keys);
          }
        } while (cursor !== '0');
      } catch {
        this.redisConnected = false;
      }
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    try {
      await this.set(key, JSON.stringify(value), ttlSeconds);
    } catch {
      // ignore serialization failure
    }
  }

  async incrWithTtl(
    key: string,
    windowSeconds: number
  ): Promise<{ count: number; ttlRemaining: number }> {
    const safeWindow = Math.max(1, Math.ceil(windowSeconds));
    if (this.client && this.redisConnected) {
      try {
        const count = await this.client.incr(key);
        if (count === 1) {
          await this.client.expire(key, safeWindow);
        }
        const ttl = await this.client.ttl(key);
        return {
          count,
          ttlRemaining: ttl > 0 ? ttl : safeWindow,
        };
      } catch {
        this.redisConnected = false;
      }
    }

    const now = Date.now();
    const existing = this.memoryStore.get(key);
    if (!existing || (existing.expiresAt && existing.expiresAt <= now)) {
      this.memoryStore.set(key, {
        value: '1',
        expiresAt: now + safeWindow * 1000,
      });
      return { count: 1, ttlRemaining: safeWindow };
    }

    const nextCount = (Number(existing.value) || 0) + 1;
    existing.value = String(nextCount);
    const remaining = existing.expiresAt
      ? Math.max(1, Math.ceil((existing.expiresAt - now) / 1000))
      : safeWindow;
    return { count: nextCount, ttlRemaining: remaining };
  }

  async ttl(key: string): Promise<number> {
    if (this.client && this.redisConnected) {
      try {
        return await this.client.ttl(key);
      } catch {
        this.redisConnected = false;
      }
    }
    const existing = this.memoryStore.get(key);
    if (!existing || !existing.expiresAt) return -1;
    const rem = Math.ceil((existing.expiresAt - Date.now()) / 1000);
    if (rem <= 0) {
      this.memoryStore.delete(key);
      return -2;
    }
    return rem;
  }

  async getHealthInfo(): Promise<RedisHealthInfo> {
    if (this.client && this.redisConnected) {
      const start = Date.now();
      try {
        await this.client.ping();
        const dbsize = await this.client.dbsize();
        return {
          mode: 'redis',
          connected: true,
          latencyMs: Date.now() - start,
          keysCount: dbsize,
        };
      } catch {
        this.redisConnected = false;
      }
    }
    return {
      mode: 'memory-fallback',
      connected: true,
      latencyMs: 0,
      keysCount: this.memoryStore.size,
    };
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
