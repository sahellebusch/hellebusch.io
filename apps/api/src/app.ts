import "reflect-metadata";
import { Controller, Inject, Module, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Implement, implement, ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Response } from "express";
import { contract } from "@house/contract";
import { CHAT_MODEL, ChatService } from "./chat";
import { DatabaseConnection } from "./db/index";
import { MemberSession } from "./domains/identity/application/services/household-access.guard";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import { IdentityModule } from "./domains/identity/identity.module";
import { MemberStateModule } from "./domains/member-state/member-state.module";
import { householdModel } from "./model";
import { registerDatabaseModule } from "./modules/database/database.module";
import { HealthModule } from "./modules/health/health.module";
import { PlatformService } from "./platform";
import { orpcDomainErrorInterceptor } from "./shared/ddd/domain-error";

export type DatabaseSource =
  DatabaseConnection | { readonly connection: DatabaseConnection };

const remainingRoutes = {
  send: contract.send,
  listMyStreaks: contract.listMyStreaks,
  listHouseholdStreaks: contract.listHouseholdStreaks,
};

const api = implement(remainingRoutes);

@Controller()
class RemainingController {
  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(PlatformService) private readonly platform: PlatformService,
  ) {}

  @Implement(remainingRoutes)
  routes(@MemberSession() session: Session, @Res() _res: Response) {
    return api.router({
      send: api.send.handler(({ input }) =>
        this.chat.send(session, input.message, input.history),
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
  database: DatabaseSource,
  model: LanguageModelV4 = householdModel(),
) {
  const connection =
    database instanceof DatabaseConnection ? database : database.connection;

  @Module({
    imports: [
      ORPCModule.forRoot({
        interceptors: [orpcDomainErrorInterceptor],
      }),
      registerDatabaseModule(connection),
      HealthModule,
      IdentityModule,
      MemberStateModule,
    ],
    controllers: [RemainingController],
    providers: [
      { provide: CHAT_MODEL, useValue: model },
      PlatformService,
      ChatService,
    ],
  })
  class AppModule {}

  return NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
}
