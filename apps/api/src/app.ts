import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { DatabaseConnection } from "./db/index";
import { registerChatModule } from "./domains/chat/chat.module";
import { IdentityModule } from "./domains/identity/identity.module";
import { MemberStateModule } from "./domains/member-state/member-state.module";
import { PlatformModule } from "./domains/platform/platform.module";
import { registerDatabaseModule } from "./modules/database/database.module";
import { HealthModule } from "./modules/health/health.module";
import { orpcDomainErrorInterceptor } from "./shared/ddd/domain-error";

export type DatabaseSource =
  DatabaseConnection | { readonly connection: DatabaseConnection };

export async function createApp(
  database: DatabaseSource,
  model?: LanguageModelV4,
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
      PlatformModule,
      registerChatModule(model),
    ],
  })
  class AppModule {}

  return NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
}
