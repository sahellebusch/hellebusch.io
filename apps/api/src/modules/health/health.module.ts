import {
  Controller,
  Get,
  Inject,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { DatabaseLifecyclePort } from "../database/database.module";

@Controller()
export class HealthProbeController {
  constructor(
    @Inject(DatabaseLifecyclePort)
    private readonly database: DatabaseLifecyclePort,
  ) {}

  @Get("/health")
  async health() {
    try {
      await this.database.checkDatabase();
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false });
    }
  }
}

@Module({
  controllers: [HealthProbeController],
})
export class HealthProbeModule {}
