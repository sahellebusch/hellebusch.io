import { Module } from "@nestjs/common";
import { MemberStateModule } from "../member-state/member-state.module";
import { PlatformOrpcController } from "./application/controllers/platform.orpc.controller";
import { HouseholdStreaksService } from "./application/services/household-streaks.service";

@Module({
  imports: [MemberStateModule],
  controllers: [PlatformOrpcController],
  providers: [HouseholdStreaksService],
})
export class PlatformModule {}
