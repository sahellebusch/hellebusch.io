const REPLY_LIMIT = 4000;

const DEFAULT_KNOWN_OPERATIONS = [
  "getSettings",
  "updatePreferences",
  "updateReminders",
  "saveCycle",
  "endCycle",
  "saveItem",
  "saveMix",
] as const;

export class ChatGuardrailsDomainService {
  checkBlockedPrompt(message: string): string | null {
    if (
      /\b(password|sign in|login|secret|token|account|api key|email|invite|member|spouse|wife|husband)\b|@/i.test(
        message,
      )
    ) {
      return "Keep account details and secrets out of chat.";
    }
    if (
      /\b(dosage|prescribe|diagnose)\b|\b(what|which) doses?\b|\bshould I (take|inject)\b|\bhow much\b.{0,40}\b(take|inject|dose)\b/i.test(
        message,
      )
    ) {
      return "I can record a schedule or mix you specify, but I can’t recommend doses or treatment.";
    }
    return null;
  }

  extractExplicitDates(message: string): [string, ...string[]] | null {
    const matches = message.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    return matches && matches.length > 0
      ? (matches as [string, ...string[]])
      : null;
  }

  looksLikeToolPayload(
    text: string,
    toolNames: readonly string[] = DEFAULT_KNOWN_OPERATIONS,
  ): boolean {
    const trimmed = text.trim();
    if (!trimmed.startsWith("{")) return false;
    return toolNames.some((name) => trimmed.includes(`"${name}"`));
  }

  formatPlainReply(
    text: string,
    fallback: string,
    toolNames: readonly string[] = DEFAULT_KNOWN_OPERATIONS,
  ): string {
    const trimmed = text.trim().slice(0, REPLY_LIMIT);
    if (!trimmed || this.looksLikeToolPayload(trimmed, toolNames)) {
      return fallback;
    }
    return trimmed;
  }
}
