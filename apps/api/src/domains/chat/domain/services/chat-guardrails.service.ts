const REPLY_LIMIT = 4000;

const DEFAULT_KNOWN_OPERATIONS = [
  "getSettings",
  "updatePreferences",
  "saveCycle",
  "endCycle",
  "saveItem",
  "saveMix",
  "getRegimen",
  "getWorkoutFacts",
  "saveExercise",
  "saveRoutine",
  "updateWorkoutPreferences",
  "listRecipes",
  "getRecipe",
  "searchRecipes",
  "importRecipe",
  "saveRecipe",
  "getChoreBoard",
  "getChoresToday",
  "getChore",
  "listTodos",
  "getTodo",
  "saveChore",
  "archiveChore",
  "saveTodo",
  "archiveTodo",
  "completeChore",
  "undoCompleteChore",
  "completeTodo",
  "undoTodo",
  "assignChore",
  "assignTodo",
  "web_search",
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
    if (
      /\b\d+(?:\.\d+)?\s*iu\b/i.test(message) &&
      !/\b(?:supplement|vitamin)\b/i.test(message)
    ) {
      return "IU (International Units) isn’t the same as U-100 syringe units. Tell me the peptide dose in mg or mcg, or the U-100 syringe units (like ‘2 units’) along with your vial mix.";
    }
    if (/\bu-?(?:40|50)\b/i.test(message)) {
      return "Syringe unit conversion only supports U-100 syringes (100 units = 1 ml). Tell me the dose in mg or mcg, or U-100 syringe units.";
    }
    return null;
  }

  extractExplicitDates(message: string): [string, ...string[]] | null {
    const matches = message.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    return matches && matches.length > 0
      ? ([...new Set(matches)] as [string, ...string[]])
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
