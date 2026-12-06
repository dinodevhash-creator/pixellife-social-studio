import type { AutoUploadService } from './autoUploader.js';
import type { ClipperEngine } from './clipperEngine.js';
import type { StudioOrchestrator } from './orchestrator.js';

export class StudioScheduler {
  private timer: NodeJS.Timeout | null = null;
  private lastAutopilotRunAt = 0;

  constructor(
    private readonly orchestrator: StudioOrchestrator,
    private readonly autoUploader?: AutoUploadService,
    private readonly clipperEngine?: ClipperEngine,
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
      // 1. Advance internal studio clock
      const speed = Number(this.orchestrator.repo.getSetting('simulation_speed') ?? 1);
      this.orchestrator.tickStudioClock(15 * Math.max(1, speed));

      // 2. Publish due scheduled clips across all active clipper accounts
      await this.orchestrator.publishDueScheduled();

      // 3. Auto-Watch Google Drive folders per clipper account
      await this.clipperEngine?.syncDueAccountsIfNeeded();

      // 4. Legacy global auto-watch (if previously enabled)
      await this.autoUploader?.syncIfDue();

      // 5. Legacy Autopilot cycle if explicitly enabled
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
