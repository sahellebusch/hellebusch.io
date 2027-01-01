import { applyDecorators, Injectable } from "@nestjs/common";
import { DiscoveryService } from "@nestjs/core";
import type { ToolSet } from "ai";
import type { ChatImage } from "@house/contract";

export type ChatToolTurn = {
  readonly role: "user" | "assistant";
  readonly text: string;
};

export type ChatToolScope = {
  readonly seat: number;
  readonly key: string;
  readonly expires?: number;
  readonly images?: readonly ChatImage[];
};

export function chatToolImages(scope: ChatToolScope): readonly ChatImage[] {
  return scope.images ?? [];
}

export interface ChatToolProvider {
  buildToolSet(
    scope: ChatToolScope,
    message: string,
    history?: readonly ChatToolTurn[],
  ): ToolSet;
}

export const ChatToolMarker = DiscoveryService.createDecorator();

export function ChatTool(): ClassDecorator {
  return applyDecorators(Injectable(), ChatToolMarker());
}
