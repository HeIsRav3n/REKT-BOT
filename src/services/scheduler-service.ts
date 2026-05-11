import { ethers } from "ethers";
import { logger } from "../core/logger";
import { SniperRuntime } from "../runtime/sniper-runtime";

type SchedulerAction = "start" | "stop";
type SchedulerTrigger = "time" | "block";

interface ScheduledJob {
  id: string;
  action: SchedulerAction;
  trigger: SchedulerTrigger;
  runAtMs?: number;
  runAtBlock?: number;
  createdAtMs: number;
}

export class SchedulerService {
  private readonly jobs = new Map<string, ScheduledJob>();
  private interval: NodeJS.Timeout | null = null;
  private initialized = false;

  constructor(
    private readonly provider: ethers.Provider,
    private readonly runtime: SniperRuntime,
  ) {}

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.interval = setInterval(() => this.tickTime(), 1000);
    this.provider.on("block", (blockNumber: number) => {
      this.tickBlock(blockNumber);
    });
  }

  shutdown(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.provider.removeAllListeners("block");
  }

  scheduleAtTime(action: SchedulerAction, epochMs: number): ScheduledJob {
    const id = `job-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const job: ScheduledJob = {
      id,
      action,
      trigger: "time",
      runAtMs: epochMs,
      createdAtMs: Date.now(),
    };
    this.jobs.set(id, job);
    return job;
  }

  scheduleAtBlock(action: SchedulerAction, blockNumber: number): ScheduledJob {
    const id = `job-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const job: ScheduledJob = {
      id,
      action,
      trigger: "block",
      runAtBlock: blockNumber,
      createdAtMs: Date.now(),
    };
    this.jobs.set(id, job);
    return job;
  }

  cancel(jobId: string): boolean {
    return this.jobs.delete(jobId);
  }

  list(): ScheduledJob[] {
    return [...this.jobs.values()].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  private tickTime(): void {
    const now = Date.now();
    for (const job of this.jobs.values()) {
      if (job.trigger !== "time" || !job.runAtMs) continue;
      if (now >= job.runAtMs) {
        this.execute(job);
      }
    }
  }

  private tickBlock(blockNumber: number): void {
    for (const job of this.jobs.values()) {
      if (job.trigger !== "block" || !job.runAtBlock) continue;
      if (blockNumber >= job.runAtBlock) {
        this.execute(job);
      }
    }
  }

  private execute(job: ScheduledJob): void {
    this.jobs.delete(job.id);
    if (job.action === "start") {
      this.runtime.start();
    } else {
      this.runtime.stop();
    }
    logger.info({ job }, "Scheduler job executed");
  }
}
