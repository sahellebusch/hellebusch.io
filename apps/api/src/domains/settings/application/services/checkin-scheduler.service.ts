import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PushCheckinService } from "./push-checkin.service";

const TICK_MS = 30_000;

@Injectable()
export class CheckinSchedulerService implements OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    @Inject(PushCheckinService)
    private readonly checkins: PushCheckinService,
  ) {}

  start(): void {
    if (this.timer) return;
    const tick = () => {
      void this.checkins.sendDueCheckins().catch(() => {
        console.warn("Could not process daily check-ins.");
      });
    };
    tick();
    this.timer = setInterval(tick, TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
