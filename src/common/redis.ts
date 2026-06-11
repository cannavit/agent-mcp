import { Redis } from 'ioredis';
import { config } from '../config/env.js';

interface RedisClient {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number | void>;
}

let client: RedisClient | null = null;

export function getRedisClient(): RedisClient | null {
  if (client) return client;
  if (!config.redisUri) return null;
  try {
    const r = new Redis(config.redisUri, {
      maxRetriesPerRequest: 1,
      retryStrategy() {
        return null;
      },
      lazyConnect: true,
    });
    client = r;
    return client;
  } catch {
    return null;
  }
}
