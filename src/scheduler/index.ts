import type { Express } from 'express';
import { startWorker, stopWorker } from './workers.js';
import { closeQueues, getAgentTaskQueue } from './queues.js';
import { closeBullConnection } from './connection.js';
import { createDashboardRouter } from './dashboard.js';

export interface SchedulerInstance {
  shutdown: () => Promise<void>;
}

export function setupScheduler(app: Express, dashboardPath: string = '/admin/queues'): SchedulerInstance {
  const queue = getAgentTaskQueue();
  const worker = startWorker();

  if (queue && worker) {
    const dashboardAdapter = createDashboardRouter(dashboardPath);
    if (dashboardAdapter) {
      app.use(dashboardPath, dashboardAdapter.getRouter());
      console.error(`[Scheduler] Bull Board dashboard at ${dashboardPath}`);
    }
    console.error('[Scheduler] AgentTask worker started');
  } else {
    console.warn('[Scheduler] Redis not available — scheduler disabled');
  }

  return {
    shutdown: async () => {
      console.error('[Scheduler] Shutting down...');
      await stopWorker();
      await closeQueues();
      await closeBullConnection();
      console.error('[Scheduler] Shutdown complete');
    },
  };
}
