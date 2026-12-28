import { applyDecorators, Injectable } from "@nestjs/common";
import { DiscoveryService } from "@nestjs/core";
import type { ToolSet } from "ai";
import type { Session } from "../../../identity/domain/entities/session.entity";

export type ChatToolScope =
  Session | { readonly seat: number; readonly key: string };

export interface ChatToolProvider {
  buildToolSet(scope: ChatToolScope, message: string): ToolSet;
}

export const ChatToolMarker = DiscoveryService.createDecorator();

export function ChatTool(): ClassDecorator {
  return applyDecorators(Injectable(), ChatToolMarker());
}
