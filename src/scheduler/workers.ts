import { Worker, Job } from 'bullmq';
import { getBullConnectionOptions } from './connection.js';

const AGENT_TASK_QUEUE = 'AgentTask';

export interface AgentTaskPayload {
  taskId: string;
  type?: string;
  data?: Record<string, unknown>;
}

let worker: Worker | null = null;

async function processAgentTask(job: Job<AgentTaskPayload>): Promise<void> {
  const { type, data } = job.data;

  if (type === 'http-request' && data) {
    const { url, method, headers, body } = data as {
      url: string;
      method: string;
      headers: Record<string, string>;
      body?: unknown;
    };

    console.log(`[AgentTask Worker] Executing ${method} ${url}`);

    const fetchOptions: RequestInit = {
      method,
      headers: headers || {},
    };

    if (body && method !== 'GET' && method !== 'HEAD') {
      fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
      if (!headers['content-type'] && !headers['Content-Type']) {
        (fetchOptions.headers as Record<string, string>)['content-type'] = 'application/json';
      }
    }

    const response = await fetch(url, fetchOptions);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    console.log(`[AgentTask Worker] ${method} ${url} -> ${response.status}`);
    return;
  }

  console.log(`[AgentTask Worker] Processing job ${job.id}:`, JSON.stringify(job.data));
}

export function startWorker(): Worker | null {
  if (worker) return worker;
  const connection = getBullConnectionOptions();
  if (!connection) return null;
  worker = new Worker(AGENT_TASK_QUEUE, processAgentTask, {
    connection,
    concurrency: 5,
  });

  worker.on('completed', (job) => {
    console.log(`[AgentTask Worker] Job ${job.id} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[AgentTask Worker] Job ${job?.id} failed:`, err);
  });

  return worker;
}

export async function stopWorker(): Promise<void> {
  if (worker) {
    await worker.close();
    worker = null;
  }
}
