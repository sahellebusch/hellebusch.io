import { Inject, Injectable } from "@nestjs/common";
import type { DecideResult } from "@house/contract";
import {
  ApplyHealthPreviewCommand,
  ApplyHealthPreviewCommandHandler,
} from "../../../health/application/cqrs/commands/apply-health-preview.command";
import {
  ConsumePreviewCommand,
  ConsumePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/consume-preview.command";
import {
  ApplySettingsPreviewCommand,
  ApplySettingsPreviewCommandHandler,
} from "../../../settings/application/cqrs/commands/apply-settings-preview.command";
import {
  ApplyWorkoutPreviewCommand,
  ApplyWorkoutPreviewCommandHandler,
} from "../../../workout/application/cqrs/commands/apply-workout-preview.command";
import {
  ApplyChoresPreviewCommand,
  ApplyChoresPreviewCommandHandler,
} from "../../../chores/application/cqrs/commands/apply-chores-preview.command";
import {
  ApplyKitchenPreviewCommand,
  ApplyKitchenPreviewCommandHandler,
} from "../../../kitchen/application/cqrs/commands/apply-kitchen-preview.command";

export interface DecisionSessionScope {
  readonly seat: number;
  readonly key: string;
}

@Injectable()
export class PreviewDecisionService {
  constructor(
    @Inject(ConsumePreviewCommandHandler)
    private readonly consumePreview: ConsumePreviewCommandHandler,
    @Inject(ApplySettingsPreviewCommandHandler)
    private readonly applySettings: ApplySettingsPreviewCommandHandler,
    @Inject(ApplyHealthPreviewCommandHandler)
    private readonly applyHealth: ApplyHealthPreviewCommandHandler,
    @Inject(ApplyWorkoutPreviewCommandHandler)
    private readonly applyWorkout: ApplyWorkoutPreviewCommandHandler,
    @Inject(ApplyKitchenPreviewCommandHandler)
    private readonly applyKitchen: ApplyKitchenPreviewCommandHandler,
    @Inject(ApplyChoresPreviewCommandHandler)
    private readonly applyChores: ApplyChoresPreviewCommandHandler,
  ) {}

  // Deliberately not exposed as a chat tool. Only explicit user confirmation calls this.
  async decide(
    scope: DecisionSessionScope,
    id: string,
    confirm: boolean,
  ): Promise<DecideResult> {
    const draft = this.consumePreview.execute(
      new ConsumePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        previewId: id,
      }),
    );

    if (!confirm) {
      return { committed: false };
    }

    switch (draft.domain) {
      case "settings":
        await this.applySettings.execute(
          new ApplySettingsPreviewCommand({
            seat: scope.seat,
            expectedRevision: draft.expectedRevision,
            payload: draft.payload,
          }),
        );
        break;
      case "health":
        await this.applyHealth.execute(
          new ApplyHealthPreviewCommand({
            seat: scope.seat,
            expectedRevision: draft.expectedRevision,
            payload: draft.payload,
          }),
        );
        break;
      case "workout":
        await this.applyWorkout.execute(
          new ApplyWorkoutPreviewCommand({
            seat: scope.seat,
            expectedRevision: draft.expectedRevision,
            payload: draft.payload,
          }),
        );
        break;
      case "kitchen":
        await this.applyKitchen.execute(
          new ApplyKitchenPreviewCommand({
            seat: scope.seat,
            expectedRevision: draft.expectedRevision,
            payload: draft.payload,
          }),
        );
        break;
      case "chores":
        await this.applyChores.execute(
          new ApplyChoresPreviewCommand({
            seat: scope.seat,
            expectedRevision: draft.expectedRevision,
            payload: draft.payload,
          }),
        );
        break;
    }

    return { committed: true };
  }
}
