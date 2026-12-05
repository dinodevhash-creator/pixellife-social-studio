import type { AutoUploadService } from './autoUploader.js';
import type { StudioOrchestrator } from './orchestrator.js';

export class StudioScheduler {
  private timer: NodeJS.Timeout | null = null;
  private lastAutopilotRunAt = 0;

  constructor(
    private readonly orchestrator: StudioOrchestrator,
    private readonly autoUploader?: AutoUploadService,
  ) {}

  start(intervalMs = 10_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    try {
      // 1. Advance cozy Pixel Life world clock (15 in-game mins per tick)
      const speed = Number(this.orchestrator.repo.getSetting('simulation_speed') ?? 1);
      this.orchestrator.tickStudioClock(15 * Math.max(1, speed));

      // 2. Publish due scheduled posts automatically via Raka
      await this.orchestrator.publishDueScheduled();

      // 3. Auto-Watch Google Drive folder for ready-made videos (pre-upload prep only)
      await this.autoUploader?.syncIfDue();

      // 4. Run Autopilot cycle if enabled, interval elapsed, and scheduled queue isn't already full
      const brand = this.orchestrator.repo.getBrand();
      const summary = this.orchestrator.repo.getAnalyticsSummary();
      const intervalMs = Math.max(1, brand.autopilotIntervalMin) * 60_000;
      if (
        brand.autopilotEnabled &&
        summary.scheduledCount < 10 &&
        !this.orchestrator.isPipelineRunning() &&
        Date.now() - this.lastAutopilotRunAt >= intervalMs
      ) {
        this.lastAutopilotRunAt = Date.now();
        await this.orchestrator.runContentCycle();
      }
    } catch (err) {
      console.error('[StudioScheduler] Tick error:', err);
    }
  }
}
