import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { json, type NextFunction, type Request, type Response } from "express";
import { DatabaseConnection } from "./db/index";
import { registerChatModule } from "./domains/chat/chat.module";
import { HealthModule } from "./domains/health/health.module";
import { IdentityModule } from "./domains/identity/identity.module";
import {
  registerKitchenModule,
  type KitchenRuntimePorts,
} from "./domains/kitchen/kitchen.module";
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
  kitchen?: KitchenRuntimePorts,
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
      registerKitchenModule(kitchen),
      registerChatModule(model, suggestions, kitchen),
    ],
  })
  class AppModule {}

  const app = (await NestFactory.create(AppModule, {
    logger: ["error", "warn"],
    bodyParser: false,
  })) as NestExpressApplication;
  app.use((req: Request, res: Response, next: NextFunction) => {
    json({
      limit: IMAGE_JSON_PATHS.has(req.path) ? "12mb" : "100kb",
    })(req, res, next);
  });
  return app;
}

const IMAGE_JSON_PATHS = new Set([
  "/api/v1/chat.send",
  "/api/v1/chat.stream",
  "/api/v1/kitchen.importRecipe",
  "/api/v1/kitchen.saveRecipe",
]);
