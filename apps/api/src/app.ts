import "reflect-metadata";
import { Controller, Get, Inject, Module, Req, Res } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { Implement, implement, ORPCModule } from "@orpc/nest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { Response } from "express";
import { contract } from "@house/contract";
import { Access, type Authenticated } from "./access";
import { CHAT_MODEL, ChatService } from "./chat";
import { SettingsService } from "./settings";
import { Store } from "./store";

const api = implement(contract);

@Controller()
class HouseholdController {
  constructor(
    @Inject(Access) private access: Access,
    @Inject(SettingsService) private settings: SettingsService,
    @Inject(ChatService) private chat: ChatService,
  ) {}

  @Implement(contract)
  routes(@Req() req: Authenticated, @Res() res: Response) {
    const session = req.member;
    return api.router({
      login: api.login.handler(({ input }) =>
        this.access.login(req, res, input),
      ),
      setupStatus: api.setupStatus.handler(() => this.access.setupStatus()),
      setup: api.setup.handler(({ input }) => this.access.setup(input)),
      me: api.me.handler(() => ({ sessionKey: session.key })),
      logout: api.logout.handler(() => this.access.logout(req, res)),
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
      send: api.send.handler(({ input }) =>
        this.chat.send(session, input.message),
      ),
      decide: api.decide.handler(({ input }) =>
        this.settings.decide(session, input.id, input.confirm),
      ),
    });
  }
}

@Controller()
class HealthController {
  @Get("/health")
  health() {
    return { ok: true };
  }
}

export function localModel() {
  return createOpenAICompatible({
    name: "ollama",
    baseURL: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/v1",
  })(process.env.OLLAMA_MODEL || "qwen3:4b-instruct");
}

export function createApp(store: Store, model: LanguageModelV4 = localModel()) {
  @Module({
    imports: [ORPCModule.forRoot({})],
    controllers: [HouseholdController, HealthController],
    providers: [
      { provide: Store, useValue: store },
      { provide: CHAT_MODEL, useValue: model },
      Access,
      { provide: APP_GUARD, useExisting: Access },
      SettingsService,
      ChatService,
    ],
  })
  class AppModule {}
  return NestFactory.create(AppModule, { logger: ["error", "warn"] });
}
