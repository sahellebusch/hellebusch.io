import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { DatabaseConnection } from "./db/index";
import { registerChatModule } from "./domains/chat/chat.module";
import { HealthModule } from "./domains/health/health.module";
import { IdentityModule } from "./domains/identity/identity.module";
import { PreviewsModule } from "./domains/previews/previews.module";
import { SettingsModule } from "./domains/settings/settings.module";
import type { WorkoutSuggestionPort } from "./domains/workout/domain/ports/workout-suggestion.port";
import { registerWorkoutModule } from "./domains/workout/workout.module";
import { registerDatabaseModule } from "./modules/database/database.module";
import { HealthProbeModule } from "./modules/health/health.module";
import { orpcDomainErrorInterceptor } from "./shared/ddd/domain-error";

export type DatabaseSource =
  DatabaseConnection | { readonly connection: DatabaseConnection };

export async function createApp(
  database: DatabaseSource,
  model?: LanguageModelV4,
  suggestions?: WorkoutSuggestionPort,
) {
  const connection =
    database instanceof DatabaseConnection ? database : database.connection;

  @Module({
    imports: [
      ORPCModule.forRoot({
        interceptors: [orpcDomainErrorInterceptor],
      }),
      registerDatabaseModule(connection),
      HealthProbeModule,
      IdentityModule,
      PreviewsModule,
      SettingsModule,
      HealthModule,
      registerWorkoutModule(suggestions),
      registerChatModule(model, suggestions),
    ],
  })
  class AppModule {}

  return NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
}
