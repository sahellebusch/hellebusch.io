import type { RegimenKind } from "@house/contract";

export const healthKeys = {
  today: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "today", sessionKey] as const,
  history: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "history", sessionKey] as const,
  items: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "items", sessionKey] as const,
  mixes: (sessionKey: string) =>
    ["health", "peptide", "mixes", sessionKey] as const,
  cycles: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "cycles", sessionKey] as const,
  logs: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "logs", sessionKey] as const,
  streaks: (kind: RegimenKind, sessionKey: string) =>
    ["health", kind, "streaks", sessionKey] as const,
};
