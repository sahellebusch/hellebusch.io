import "reflect-metadata";
import { Controller, Inject, Module, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Implement, implement, ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Response } from "express";
import { contract } from "@house/contract";
import { CHAT_MODEL, ChatService } from "./chat";
import { MemberSession } from "./domains/identity/application/services/household-access.guard";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import { IdentityModule } from "./domains/identity/identity.module";
import { householdModel } from "./model";
import { registerDatabaseModule } from "./modules/database/database.module";
import { HealthModule } from "./modules/health/health.module";
import { PlatformService } from "./platform";
import { RegimenService } from "./regimen";
import { SettingsService } from "./settings";
import { orpcDomainErrorInterceptor } from "./shared/ddd/domain-error";
import { Store } from "./store";

const remainingRoutes = {
  getSettings: contract.getSettings,
  saveCycle: contract.saveCycle,
  endCycle: contract.endCycle,
  updatePreferences: contract.updatePreferences,
  updateReminders: contract.updateReminders,
  saveItem: contract.saveItem,
  saveMix: contract.saveMix,
  send: contract.send,
  decide: contract.decide,
  calculateDilution: contract.calculateDilution,
  getToday: contract.getToday,
  listHistory: contract.listHistory,
  listItems: contract.listItems,
  listMixes: contract.listMixes,
  listCycles: contract.listCycles,
  logDose: contract.logDose,
  skipDose: contract.skipDose,
  correctLog: contract.correctLog,
  listMyStreaks: contract.listMyStreaks,
  listHouseholdStreaks: contract.listHouseholdStreaks,
};

const api = implement(remainingRoutes);

@Controller()
class HouseholdController {
  constructor(
    @Inject(SettingsService) private settings: SettingsService,
    @Inject(ChatService) private chat: ChatService,
    @Inject(RegimenService) private regimen: RegimenService,
    @Inject(PlatformService) private platform: PlatformService,
  ) {}

  @Implement(remainingRoutes)
  routes(@MemberSession() session: Session, @Res() _res: Response) {
    return api.router({
      getSettings: api.getSettings.handler(() =>
        this.settings.getSettings(session),
      ),
      saveCycle: api.saveCycle.handler(({ input }) =>
        this.settings.saveCycle(session, input),
      ),
      endCycle: api.endCycle.handler(({ input }) =>
        this.settings.endCycle(session, input),
      ),
      updatePreferences: api.updatePreferences.handler(({ input }) =>
        this.settings.updatePreferences(session, input),
      ),
      updateReminders: api.updateReminders.handler(({ input }) =>
        this.settings.updateReminders(session, input),
      ),
      saveItem: api.saveItem.handler(({ input }) =>
        this.settings.saveItem(session, input),
      ),
      saveMix: api.saveMix.handler(({ input }) =>
        this.settings.saveMix(session, input),
      ),
      send: api.send.handler(({ input }) =>
        this.chat.send(session, input.message, input.history),
      ),
      decide: api.decide.handler(({ input }) =>
        this.settings.decide(session, input.id, input.confirm),
      ),
      calculateDilution: api.calculateDilution.handler(({ input }) =>
        this.regimen.calculateDilution(session, input),
      ),
      getToday: api.getToday.handler(() => this.regimen.getToday(session)),
      listHistory: api.listHistory.handler(({ input }) =>
        this.regimen.listHistory(session, input),
      ),
      listItems: api.listItems.handler(() => this.regimen.listItems(session)),
      listMixes: api.listMixes.handler(() => this.regimen.listMixes(session)),
      listCycles: api.listCycles.handler(() =>
        this.regimen.listCycles(session),
      ),
      logDose: api.logDose.handler(({ input }) =>
        this.regimen.logDose(session, input),
      ),
      skipDose: api.skipDose.handler(({ input }) =>
        this.regimen.skipDose(session, input),
      ),
      correctLog: api.correctLog.handler(({ input }) =>
        this.regimen.correctLog(session, input),
      ),
      listMyStreaks: api.listMyStreaks.handler(() =>
        this.platform.listMyStreaks(session),
      ),
      listHouseholdStreaks: api.listHouseholdStreaks.handler(() =>
        this.platform.listHouseholdStreaks(session),
      ),
    });
  }
}

export async function createApp(
  store: Store,
  model: LanguageModelV4 = householdModel(),
) {
  @Module({
    imports: [
      ORPCModule.forRoot({
        interceptors: [orpcDomainErrorInterceptor],
      }),
      registerDatabaseModule(store.connection),
      HealthModule,
      IdentityModule,
    ],
    controllers: [HouseholdController],
    providers: [
      { provide: Store, useValue: store },
      { provide: CHAT_MODEL, useValue: model },
      SettingsService,
      RegimenService,
      PlatformService,
      ChatService,
    ],
  })
  class AppModule {}
  return NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
}
