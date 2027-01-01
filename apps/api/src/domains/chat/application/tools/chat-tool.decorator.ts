import { applyDecorators, Injectable } from "@nestjs/common";
import { DiscoveryService } from "@nestjs/core";
import type { ToolSet } from "ai";
import type { ChatImage } from "@house/contract";
import type { Session } from "../../../identity/domain/entities/session.entity";
import type { ChatConversationTurn } from "../../domain/services/chat-cycle-intent.service";

export type ChatToolScope =
  | Session
  | {
      readonly seat: number;
      readonly key: string;
      readonly images?: readonly ChatImage[];
    };

export function chatToolImages(scope: ChatToolScope): readonly ChatImage[] {
  return "images" in scope && scope.images ? scope.images : [];
}

export interface ChatToolProvider {
  buildToolSet(
    scope: ChatToolScope,
    message: string,
    history?: readonly ChatConversationTurn[],
  ): ToolSet;
}

export const ChatToolMarker = DiscoveryService.createDecorator();

export function ChatTool(): ClassDecorator {
  return applyDecorators(Injectable(), ChatToolMarker());
}
