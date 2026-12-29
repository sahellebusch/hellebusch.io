import { Inject, Injectable } from "@nestjs/common";
import {
  healthOperations,
  type HealthOperation,
  type Input,
  type Preview,
} from "@house/contract";
import {
  StageHealthPreviewCommand,
  StageHealthPreviewCommandHandler,
} from "../../../health/application/cqrs/commands/stage-health-preview.command";
import {
  ChatCycleIntentDomainService,
  type ChatConversationTurn,
  type CycleToolPatch,
  type ExtractedCycleIntent,
} from "../../domain/services/chat-cycle-intent.service";

@Injectable()
export class HealthChatToolService {
  constructor(
    @Inject(StageHealthPreviewCommandHandler)
    private readonly stageHealthPreview: StageHealthPreviewCommandHandler,
    @Inject(ChatCycleIntentDomainService)
    private readonly cycleIntent: ChatCycleIntentDomainService,
  ) {}

  extractIntent(
    message: string,
    history?: readonly ChatConversationTurn[],
  ): ExtractedCycleIntent {
    return this.cycleIntent.extractIntent(message, history);
  }

  async stagePreview<K extends HealthOperation>(params: {
    readonly scope: { readonly seat: number; readonly key: string };
    readonly operation: K;
    readonly input: Input<K>;
    readonly intent: ExtractedCycleIntent;
  }): Promise<Preview> {
    const input =
      params.operation === "saveCycle"
        ? (healthOperations.saveCycle["~orpc"].inputSchema!.parse(
            this.cycleIntent.reconcileSaveCyclePatch(
              params.input as CycleToolPatch,
              params.intent,
            ),
          ) as Input<K>)
        : params.input;
    return this.stageHealthPreview.execute(
      new StageHealthPreviewCommand({
        seat: params.scope.seat,
        sessionKey: params.scope.key,
        operation: params.operation,
        input,
      }),
    );
  }
}
