import { Redis } from 'ioredis';
import { config } from '../config/env.js';

let connection: Redis | null = null;

export function getBullConnection(): Redis {
  if (!connection) {
    connection = new Redis(config.redisUri!, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return connection;
}

export function getBullConnectionOptions(): { url: string; maxRetriesPerRequest: null; enableReadyCheck: false } | null {
  if (!config.redisUri) {
    console.warn('[Scheduler] REDIS_URI not configured — BullMQ disabled');
    return null;
  }
  return {
    url: config.redisUri,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}

export async function closeBullConnection(): Promise<void> {
  if (connection) {
    await connection.quit();
    connection = null;
  }
}
