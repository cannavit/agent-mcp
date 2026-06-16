import type { Request, Response, NextFunction } from 'express';
import { getAgentTaskQueue } from './queues.js';

interface SchedulerTaskBody {
  name?: string;
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: unknown;
  description?: string;
}

function getCronLimit(req: Request): { cron: string; count: number | null } {
  const cron = req.query.cron as string | undefined;
  const count = req.query.count as string | undefined;
  let limit: number | null = null;
  if (count) {
    const parsed = parseInt(count, 10);
    if (!isNaN(parsed) && parsed > 0) limit = parsed;
  }
  return { cron: cron || '', count: limit };
}

function getQueueOr503(res: Response): ReturnType<typeof getAgentTaskQueue> {
  const queue = getAgentTaskQueue();
  if (!queue) res.status(503).json({ error: 'Scheduler not available (Redis not configured)' });
  return queue;
}

function getId(req: Request): string | null {
  const id = req.params.id;
  if (!id || typeof id !== 'string') return null;
  return id;
}

export async function listSchedulerTasks(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const queue = getQueueOr503(res);
    if (!queue) return;

    const schedulers = await queue.getJobSchedulers();

    const tasks = schedulers.map((s) => ({
      name: s.name,
      cron: s.pattern || null,
      count: s.limit || null,
      tz: s.tz || null,
      data: s.template?.data || null,
      opts: s.template?.opts || null,
    }));

    res.json({ success: true, data: tasks });
  } catch (err) {
    next(err);
  }
}

export async function getSchedulerTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const queue = getQueueOr503(res);
    if (!queue) return;

    const id = getId(req);
    if (!id) {
      res.status(400).json({ error: 'Missing scheduler id' });
      return;
    }

    const scheduler = await queue.getJobScheduler(id);
    if (!scheduler) {
      res.status(404).json({ error: `Scheduler "${id}" not found` });
      return;
    }

    res.json({
      success: true,
      data: {
        name: scheduler.name,
        cron: scheduler.pattern || null,
        count: scheduler.limit || null,
        tz: scheduler.tz || null,
        data: scheduler.template?.data || null,
        opts: scheduler.template?.opts || null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createSchedulerTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cron, count: limit } = getCronLimit(req);
    const { name, url, method, headers, body, description } = req.body as SchedulerTaskBody;

    if (!cron) {
      res.status(400).json({ error: 'Missing "cron" query parameter' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Missing "name" in body' });
      return;
    }
    if (!url) {
      res.status(400).json({ error: 'Missing "url" in body' });
      return;
    }
    if (!method) {
      res.status(400).json({ error: 'Missing "method" in body' });
      return;
    }

    const queue = getQueueOr503(res);
    if (!queue) return;

    const repeatOpts: Record<string, unknown> = { pattern: cron };
    if (limit !== null) repeatOpts.limit = limit;

    await queue.upsertJobScheduler(
      name,
      repeatOpts,
      {
        name: 'http-request',
        data: {
          taskId: name,
          type: 'http-request',
          data: { url, method: method.toUpperCase(), headers: headers || {}, body, description: description || '' },
        },
      },
    );

    res.status(201).json({
      message: 'Scheduler task created',
      name,
      cron,
      count: limit,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSchedulerTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = getId(req);
    if (!id) {
      res.status(400).json({ error: 'Missing scheduler id' });
      return;
    }

    const { cron, count: limit } = getCronLimit(req);
    const { url, method, headers, body, description } = req.body as SchedulerTaskBody;

    if (!cron) {
      res.status(400).json({ error: 'Missing "cron" query parameter' });
      return;
    }
    if (!url) {
      res.status(400).json({ error: 'Missing "url" in body' });
      return;
    }
    if (!method) {
      res.status(400).json({ error: 'Missing "method" in body' });
      return;
    }

    const queue = getQueueOr503(res);
    if (!queue) return;

    const existing = await queue.getJobScheduler(id);
    if (!existing) {
      res.status(404).json({ error: `Scheduler "${id}" not found` });
      return;
    }

    const repeatOpts: Record<string, unknown> = { pattern: cron };
    if (limit !== null) repeatOpts.limit = limit;

    await queue.upsertJobScheduler(
      id,
      repeatOpts,
      {
        name: 'http-request',
        data: {
          taskId: id,
          type: 'http-request',
          data: { url, method: method.toUpperCase(), headers: headers || {}, body, description: description || '' },
        },
      },
    );

    res.json({
      message: 'Scheduler task updated',
      name: id,
      cron,
      count: limit,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteSchedulerTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const queue = getQueueOr503(res);
    if (!queue) return;

    const id = getId(req);
    if (!id) {
      res.status(400).json({ error: 'Missing scheduler id' });
      return;
    }

    const existing = await queue.getJobScheduler(id);
    if (!existing) {
      res.status(404).json({ error: `Scheduler "${id}" not found` });
      return;
    }

    await queue.removeJobScheduler(id);

    res.json({ success: true, message: `Scheduler "${id}" removed` });
  } catch (err) {
    next(err);
  }
}
