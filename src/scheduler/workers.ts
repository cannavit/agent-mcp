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
