import { Inject } from "@nestjs/common";
import { dynamicTool, type ToolSet } from "ai";
import { z } from "zod";
import {
  healthOperations,
  regimenUnit,
  type HealthOperation,
  type Input,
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
import { chatInputSchema } from "./chat-input-schema";
import {
  ChatTool,
  type ChatToolProvider,
  type ChatToolScope,
} from "./chat-tool.decorator";

const HEALTH_TOOL_DESCRIPTIONS: Record<HealthOperation, string> = {
  saveCycle:
    "Preview a peptide or supplement schedule, including a new item when the member gave its amount and unit. Set kind to supplement for vitamins and supplements. Call even if clock time, periodicity, or mix is missing so saved details can be reused or you can ask for what is missing. New peptide schedules need a stated pattern or on/off window; never invent daily. Convert week windows to days, stated clock times to HH:mm, and a stated morning or evening to 09:00 or 19:00. Pass syringeUnits only for U-100 syringe units; never convert them yourself. Pass mix only when vial mg and ml were stated. A mass dose does not need a vial.",
  endCycle: "Preview removal of my named peptide or supplement schedule.",
  saveItem:
    "Preview a named peptide or supplement with the default amount and unit the member entered. Set kind to supplement for vitamins and supplements. No dose advice.",
  saveMix:
    "Preview a reconstituted vial for a saved peptide: vial mg, diluent ml, optional beyond-use date the member entered. Arithmetic only.",
};

@ChatTool()
export class HealthTool implements ChatToolProvider {
  constructor(
    @Inject(StageHealthPreviewCommandHandler)
    private readonly stageHealthPreview: StageHealthPreviewCommandHandler,
    @Inject(ChatCycleIntentDomainService)
    private readonly cycleIntent: ChatCycleIntentDomainService,
  ) {}

  buildToolSet(
    scope: ChatToolScope,
    message: string,
    history?: readonly ChatConversationTurn[],
  ): ToolSet {
    const intent = this.cycleIntent.extractIntent(message, history);
    const tools: ToolSet = Object.create(null);
    for (const operation of Object.keys(
      healthOperations,
    ) as HealthOperation[]) {
      const schema = healthOperations[operation]["~orpc"];
      const inputSchema =
        operation === "saveCycle"
          ? this.cycleToolInput(intent)
          : schema.inputSchema!;
      tools[operation] = dynamicTool({
        description: HEALTH_TOOL_DESCRIPTIONS[operation],
        inputSchema: chatInputSchema(inputSchema),
        execute: async (input) => {
          const parsed = schema.inputSchema!.parse(input);
          const args =
            operation === "saveCycle"
              ? schema.inputSchema!.parse(
                  this.cycleIntent.reconcileSaveCyclePatch(
                    parsed as CycleToolPatch,
                    intent,
                  ),
                )
              : parsed;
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
  private cycleToolInput(intent: ExtractedCycleIntent) {
    const baseMix = healthOperations.saveCycle["~orpc"].inputSchema!.shape.mix;
    const dates = intent.explicitDates;
    const mixSchema = dates
      ? z
          .strictObject({
            vialMg: z.number().positive().max(1_000_000),
            diluentMl: z.number().positive().max(1_000_000),
            beyondUseOn: z.enum(dates).nullable().optional(),
          })
          .optional()
      : z
          .strictObject({
            vialMg: z.number().positive().max(1_000_000),
            diluentMl: z.number().positive().max(1_000_000),
          })
          .optional();
    void baseMix;

    const schema = healthOperations.saveCycle["~orpc"].inputSchema!.extend({
      unit: regimenUnit.optional(),
      mix: mixSchema,
    });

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
