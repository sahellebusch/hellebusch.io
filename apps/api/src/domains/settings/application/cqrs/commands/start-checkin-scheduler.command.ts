import { Inject, Injectable } from "@nestjs/common";
import { Command } from "../../../../../shared/ddd/cqrs";
import { CheckinSchedulerService } from "../../services/checkin-scheduler.service";

export class StartCheckinSchedulerCommand extends Command<void> {}

@Injectable()
export class StartCheckinSchedulerCommandHandler {
  constructor(
    @Inject(CheckinSchedulerService)
    private readonly scheduler: CheckinSchedulerService,
  ) {}

  execute(_command: StartCheckinSchedulerCommand): void {
    this.scheduler.start();
  }
}
