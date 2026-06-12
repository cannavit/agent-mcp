import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { getAgentTaskQueue } from './queues.js';

export function createDashboardRouter(path: string = '/admin/queues'): ExpressAdapter | null {
  const queue = getAgentTaskQueue();
  if (!queue) return null;

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath(path);

  createBullBoard({
    queues: [new BullMQAdapter(queue)],
    serverAdapter,
  });

  return serverAdapter;
}
