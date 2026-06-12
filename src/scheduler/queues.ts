import { Queue } from 'bullmq';
import { getBullConnectionOptions } from './connection.js';

const AGENT_TASK_QUEUE = 'AgentTask';

let agentTaskQueue: Queue | null = null;

export function getAgentTaskQueue(): Queue | null {
  if (agentTaskQueue) return agentTaskQueue;
  const connection = getBullConnectionOptions();
  if (!connection) return null;
  agentTaskQueue = new Queue(AGENT_TASK_QUEUE, { connection });
  return agentTaskQueue;
}

export async function closeQueues(): Promise<void> {
  if (agentTaskQueue) {
    await agentTaskQueue.close();
    agentTaskQueue = null;
  }
}
