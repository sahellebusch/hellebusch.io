import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PushSenderPort } from "../../domain/ports/push-sender.port";
import { PushCheckinService } from "./push-checkin.service";

const TICK_MS = 30_000;

@Injectable()
export class CheckinSchedulerService implements OnModuleInit, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    @Inject(PushCheckinService)
    private readonly checkins: PushCheckinService,
    @Inject(PushSenderPort)
    private readonly sender: PushSenderPort,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_TEST_CONTEXT) return;
    if (this.sender.isConfigured()) this.start();
  }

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
