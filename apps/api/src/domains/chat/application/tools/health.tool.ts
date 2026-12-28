import { Inject, Injectable } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import { z } from "zod";
import {
  doseUnit,
  healthOperations,
  peptideSaveItemInput,
  type HealthOperation,
  type Input,
} from "@house/contract";
import {
  StageHealthPreviewCommand,
  StageHealthPreviewCommandHandler,
} from "../../../health/application/cqrs/commands/stage-health-preview.command";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { ChatGuardrailsDomainService } from "../../domain/services/chat-guardrails.service";
import { chatInputSchema } from "./settings.tool";

const HEALTH_TOOL_DESCRIPTIONS: Record<HealthOperation, string> = {
  saveCycle:
    "Preview my named schedule. New schedules require explicit local times (HH:mm); default daily starting today. Set pattern, dates or repeating on/off days only as requested. Null clears window or end.",
  endCycle: "Preview removal of my named schedule and its repeating cycle.",
  saveItem:
    "Preview a named peptide item with the default amount and unit the member entered. No dose advice.",
  saveMix:
    "Preview a reconstituted vial for a saved peptide: vial mg, diluent ml, optional beyond-use date the member entered. Arithmetic only.",
};

@Injectable()
export class HealthTool {
  constructor(
    @Inject(StageHealthPreviewCommandHandler)
    private readonly stageHealthPreview: StageHealthPreviewCommandHandler,
    @Inject(ChatGuardrailsDomainService)
    private readonly guardrails: ChatGuardrailsDomainService,
  ) {}

  buildToolSet(
    scope: Session | { readonly seat: number; readonly key: string },
    message: string,
  ): ToolSet {
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(
      healthOperations,
    ) as HealthOperation[]) {
      const schema = healthOperations[operation]["~orpc"];
      const inputSchema =
        operation === "saveCycle"
          ? this.cycleToolInput(message)
          : operation === "endCycle"
            ? healthOperations.endCycle["~orpc"].inputSchema!.omit({
                kind: true,
              })
            : operation === "saveItem"
              ? peptideSaveItemInput
              : schema.inputSchema!;
      tools[operation] = dynamicTool({
        description: HEALTH_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(inputSchema),
        execute: async (input) => {
          const args = schema.inputSchema!.parse(input);
          const result = await this.stageHealthPreview.execute(
            new StageHealthPreviewCommand({
              seat: scope.seat,
              sessionKey: scope.key,
              operation,
              input: args as Input<HealthOperation>,
            }),
          );
          return schema.outputSchema!.parse(result);
        },
      });
    }
    return tools;
  }

  // Don't let a model invent calendar dates. The original contract still
  // validates the whole patch before the application service sees it.
  private cycleToolInput(message: string) {
    const schema = healthOperations.saveCycle["~orpc"]
      .inputSchema!.omit({ kind: true })
      .extend({ unit: doseUnit.optional() });
    const dates = this.guardrails.extractExplicitDates(message);
    if (!dates) {
      return schema.omit({ start: true }).extend({
        end: z.null().optional().describe("Only to remove an end date."),
      });
    }
    const supplied = z.enum(dates);
    return schema.extend({
      start: supplied.optional(),
      end: supplied.nullable().optional(),
    });
  }
}
