import { AgentTask, AgentPrompt } from "./schemas.js";
import { computeNextRunFromSchedule, updateTaskStatus } from "./services.js";

const CHECK_INTERVAL = 60_000;
let intervalHandle: ReturnType<typeof setInterval> | null = null;

async function executeTask(task: any): Promise<void> {
  await updateTaskStatus(task._id.toString(), "running", "Task execution started");

  const prompt = await AgentPrompt.findById(task.promptId).lean();
  if (!prompt) {
    console.error(`[Scheduler] Task ${task._id}: prompt ${task.promptId} not found, disabling`);
    await AgentTask.updateOne({ _id: task._id }, { $set: { enabled: false } });
    await updateTaskStatus(task._id.toString(), "failed", "Prompt not found");
    return;
  }

  let promptText = task.taskPrompt || prompt.content;
  const portfolioId = (task.listPortfolios && task.listPortfolios.length > 0) ? task.listPortfolios[0] : "";
  if (portfolioId) {
    promptText = promptText.replace(/\{\{portfolioId\}\}/g, portfolioId);
  }

  try {
    const { runAgentCycle } = await import("../agent/runner.js");
    console.error(`[Scheduler] Running task ${task._id} (${task.name || prompt.name})`);

    await updateTaskStatus(task._id.toString(), "running", `Executing on portfolio ${portfolioId || "N/A"}`);

    const result = await runAgentCycle({
      ownerId: String(task.ownerId),
      portfolioId,
      promptText,
      temperature: prompt.temperature ?? 0.7,
    });

    const nextRun = computeNextRunFromSchedule({
      executionDays: task.executionDays || [],
      executionHour: task.executionHour || "09:00",
      executionRepetition: task.executionRepetition || "1",
    });
    await AgentTask.updateOne(
      { _id: task._id },
      {
        $set: {
          nextRunAt: nextRun,
          status: "success",
          statusMessage: `Completed (${result?.contentLength || 0} chars)`,
        },
        $push: {
          history: new Date().toISOString(),
        },
      },
    );

    console.error(`[Scheduler] Task ${task._id} completed (${result?.contentLength || 0} chars)`);
  } catch (err: any) {
    console.error(`[Scheduler] Task ${task._id} failed:`, err.message);
    const nextRun = computeNextRunFromSchedule({
      executionDays: task.executionDays || [],
      executionHour: task.executionHour || "09:00",
      executionRepetition: task.executionRepetition || "1",
    });
    await AgentTask.updateOne(
      { _id: task._id },
      {
        $set: {
          nextRunAt: nextRun,
          status: "failed",
          statusMessage: err.message,
        },
      },
    );
  }
}

async function tick(): Promise<void> {
  try {
    const due = await AgentTask.find({
      enabled: true,
      nextRunAt: { $lte: new Date() },
    }).lean();

    for (const task of due) {
      executeTask(task).catch((err) => {
        console.error(`[Scheduler] Unhandled error in task ${task._id}:`, err.message);
      });
    }
  } catch (err: any) {
    console.error(`[Scheduler] Tick error:`, err.message);
  }
}

export function startScheduler(): void {
  if (intervalHandle) return;
  console.error(`[Scheduler] Starting (interval=${CHECK_INTERVAL}ms)`);
  intervalHandle = setInterval(tick, CHECK_INTERVAL);
  tick();
}

export function stopScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
