import { ValidationError } from "../../../../shared/ddd/domain-error";

export interface ChatConversationTurn {
  readonly role: "user" | "assistant";
  readonly text: string;
}

export interface ExtractedInlineMix {
  readonly vialMg: number;
  readonly diluentMl: number;
}

export interface ExtractedMassDose {
  readonly amount: number;
  readonly unit: "mg" | "mcg" | "IU";
}

export interface ExtractedCycleWindow {
  readonly on: number;
  readonly off: number;
  readonly hadWeeks: boolean;
}

export type ExtractedCyclePattern =
  "daily" | { readonly every: number } | { readonly days: readonly string[] };

export interface ExtractedCycleIntent {
  readonly hasFollowUpChain: boolean;
  readonly explicitDates: [string, ...string[]] | null;
  readonly explicitTimes: readonly string[];
  readonly daypartTimesOnly: boolean;
  readonly explicitWindow?: ExtractedCycleWindow;
  readonly explicitPattern?: ExtractedCyclePattern;
  readonly explicitContinuous: boolean;
  readonly explicitClearEnd: boolean;
  readonly explicitSyringeUnits?: number;
  readonly explicitMix?: ExtractedInlineMix;
  readonly hasExplicitMassDose: boolean;
  readonly explicitMassDose?: ExtractedMassDose;
}

export interface CycleToolPatch {
  name: string;
  times?: string[];
  pattern?: unknown;
  start?: string;
  end?: string | null;
  window?: { on: number; off: number } | null;
  item?: string;
  dose?: number;
  kind?: "peptide" | "supplement";
  unit?: "mg" | "mcg" | "IU" | "capsule" | "tablet" | "ml" | "g";
  syringeUnits?: number;
  mix?: {
    vialMg: number;
    diluentMl: number;
    beyondUseOn?: string | null;
  };
}

const TERMINAL_ASSISTANT_REPLY_PATTERN =
  /^(?:Review this change before I save it\.|Change saved|Cancelled · No changes made|Here are your current settings\.|Preview unavailable\.|Preview replaced)/i;

const CLARIFICATION_CUE_PATTERN =
  /\?|What time should I put it on Today|vial strength|diluent volume|Which vial mix|multiple .+ schedules|dose in mg, mcg, or U-100 units|need a time|how often|repeat schedule|\b(tell me|let me know|specify|provide|what time|which mix)\b/i;

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

function parseCountToken(raw: string): number {
  const lower = raw.toLowerCase();
  if (lower in WORD_NUMBERS) {
    return WORD_NUMBERS[lower]!;
  }
  return Number(raw);
}

export class ChatCycleIntentDomainService {
  extractIntent(
    message: string,
    history: readonly ChatConversationTurn[] = [],
  ): ExtractedCycleIntent {
    const userTurns = this.collectRelevantUserTurns(message, history);
    const combinedText = userTurns.join("\n");

    const explicitDates = this.extractDates(combinedText);
    const currentTurnTimes = this.extractClockTimes(message);
    const chainTimes = this.extractClockTimes(combinedText);
    const explicitTimes =
      currentTurnTimes.length > 0 ? currentTurnTimes : chainTimes;
    const daypartTimesOnly =
      explicitTimes.length > 0 &&
      this.extractExactClockTimes(
        currentTurnTimes.length > 0 ? message : combinedText,
      ).length === 0;

    let explicitWindow: ExtractedCycleWindow | undefined;
    let explicitPattern: ExtractedCyclePattern | undefined;
    let explicitSyringeUnits: number | undefined;
    let explicitMix: ExtractedInlineMix | undefined;
    let hasExplicitMassDose = false;
    let explicitMassDose: ExtractedMassDose | undefined;

    for (const turn of userTurns) {
      const win = this.extractWindow(turn);
      if (win) explicitWindow = win;

      const pattern = this.extractPattern(turn);
      if (pattern) explicitPattern = pattern;

      const units = this.extractSyringeUnits(turn);
      if (units !== undefined) explicitSyringeUnits = units;

      const mix = this.extractInlineMix(turn);
      if (mix) explicitMix = mix;

      const mass = this.extractMassDose(turn);
      if (mass) {
        hasExplicitMassDose = true;
        explicitMassDose = mass;
      } else if (this.containsMassDose(turn)) {
        hasExplicitMassDose = true;
      }
    }

    const explicitContinuous =
      /\b(?:continuous(?:ly)?|no\s+(?:off|window|cycle)|clear\s+window|without\s+cycling)\b/i.test(
        message,
      );
    const explicitClearEnd =
      /\b(?:no\s+end|clear\s+end|remove\s+end|indefinite(?:ly)?)\b/i.test(
        combinedText,
      );

    return {
      hasFollowUpChain: userTurns.length > 1,
      explicitDates,
      explicitTimes,
      daypartTimesOnly,
      ...(explicitWindow ? { explicitWindow } : {}),
      ...(explicitPattern ? { explicitPattern } : {}),
      explicitContinuous,
      explicitClearEnd,
      ...(explicitSyringeUnits !== undefined ? { explicitSyringeUnits } : {}),
      ...(explicitMix ? { explicitMix } : {}),
      hasExplicitMassDose,
      ...(explicitMassDose ? { explicitMassDose } : {}),
    };
  }

  reconcileSaveCyclePatch(
    patch: CycleToolPatch,
    intent: ExtractedCycleIntent,
  ): CycleToolPatch {
    const next: CycleToolPatch = { ...patch };

    // Never allow a model to guess or invent a vial concentration.
    if (next.mix !== undefined && !intent.explicitMix) {
      throw new ValidationError(
        "Tell me your vial strength in mg and diluent volume in ml—I won’t guess a concentration.",
      );
    }
    if (next.mix === undefined && intent.explicitMix) {
      next.mix = {
        vialMg: intent.explicitMix.vialMg,
        diluentMl: intent.explicitMix.diluentMl,
      };
    }

    // Never allow a model to perform syringe-unit dilution math in prose/JSON;
    // force deterministic conversion in HealthConfigurationDomainService.
    if (
      intent.explicitSyringeUnits !== undefined &&
      !intent.hasExplicitMassDose
    ) {
      next.syringeUnits = next.syringeUnits ?? intent.explicitSyringeUnits;
      delete next.dose;
      delete next.unit;
    }

    // Carry a dose the member already stated when a follow-up omits it.
    // Never keep a dose the member did not type.
    if (intent.explicitMassDose) {
      if (next.dose === undefined || next.unit === undefined) {
        next.dose = intent.explicitMassDose.amount;
        next.unit = intent.explicitMassDose.unit;
      }
    } else if (
      intent.explicitSyringeUnits === undefined &&
      next.dose !== undefined
    ) {
      delete next.dose;
      delete next.unit;
    }

    // Keep a periodicity the member stated, and never keep one they did not.
    if (intent.explicitPattern) {
      next.pattern = intent.explicitPattern;
    } else if (!intent.explicitWindow && next.pattern !== undefined) {
      delete next.pattern;
    }

    // Never allow a model to invent schedule times the member did not state.
    // A stated daypart such as "morning" is a time: 09:00, matching the
    // household morning check-in. Evening maps to 19:00.
    if (intent.daypartTimesOnly) {
      next.times = [...intent.explicitTimes];
    } else if (next.times !== undefined && intent.explicitTimes.length === 0) {
      delete next.times;
    } else if (
      next.times === undefined &&
      intent.hasFollowUpChain &&
      intent.explicitTimes.length > 0
    ) {
      next.times = [...intent.explicitTimes];
    }

    // Normalize week counts to days, preserve on/off windows across follow-ups
    // (even when the model passes `window: null` for a nullable field), and
    // avoid clearing an existing window unless the user asked for continuous.
    if (intent.explicitWindow && !intent.explicitContinuous) {
      if (
        next.window === undefined ||
        next.window === null ||
        (intent.explicitWindow.hadWeeks &&
          (next.window.on !== intent.explicitWindow.on ||
            next.window.off !== intent.explicitWindow.off))
      ) {
        next.window = {
          on: intent.explicitWindow.on,
          off: intent.explicitWindow.off,
        };
      }
    } else if (!intent.explicitContinuous && next.window === null) {
      delete next.window;
    }

    if (!intent.explicitClearEnd && next.end === null) {
      delete next.end;
    }

    return next;
  }

  private collectRelevantUserTurns(
    message: string,
    history: readonly ChatConversationTurn[],
  ): string[] {
    const priorUsers: string[] = [];
    let idx = history.length - 1;
    while (idx >= 1) {
      const assistantTurn = history[idx];
      const userTurn = history[idx - 1];
      if (
        assistantTurn?.role === "assistant" &&
        userTurn?.role === "user" &&
        !TERMINAL_ASSISTANT_REPLY_PATTERN.test(assistantTurn.text.trim()) &&
        CLARIFICATION_CUE_PATTERN.test(assistantTurn.text)
      ) {
        priorUsers.unshift(userTurn.text);
        idx -= 2;
      } else {
        break;
      }
    }
    return [...priorUsers, message];
  }

  private extractDates(text: string): [string, ...string[]] | null {
    const matches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    return matches && matches.length > 0
      ? ([...new Set(matches)] as [string, ...string[]])
      : null;
  }

  private extractClockTimes(text: string): string[] {
    const found = this.extractExactClockTimes(text);
    if (found.length > 0) return found;
    return this.extractDaypartTimes(text);
  }

  private extractExactClockTimes(text: string): string[] {
    const found: string[] = [];
    const pushUnique = (hhmm: string) => {
      if (!found.includes(hhmm)) found.push(hhmm);
    };

    const meridiemRegex =
      /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/gi;
    for (const match of text.matchAll(meridiemRegex)) {
      const rawHour = Number(match[1]);
      const minutes = match[2] ?? "00";
      const isPm = match[3]!.toLowerCase().startsWith("p");
      const hour24 =
        rawHour === 12 ? (isPm ? 12 : 0) : isPm ? rawHour + 12 : rawHour;
      pushUnique(`${String(hour24).padStart(2, "0")}:${minutes}`);
    }

    // Match explicit 24h HH:mm tokens not immediately followed by am/pm.
    const isoTimeRegex =
      /\b([01]\d|2[0-3]):([0-5]\d)\b(?!\s*(?:a\.?m\.?|p\.?m\.?))/gi;
    for (const match of text.matchAll(isoTimeRegex)) {
      pushUnique(`${match[1]}:${match[2]}`);
    }

    if (/\bnoon\b/i.test(text)) {
      pushUnique("12:00");
    }
    if (/\bmidnight\b/i.test(text)) {
      pushUnique("00:00");
    }

    return found;
  }

  private extractDaypartTimes(text: string): string[] {
    const found: string[] = [];
    const reply = text.trim();
    if (
      /\b(?:in the morning|this morning|every morning|each morning|mornings)\b/i.test(
        text,
      ) ||
      /^(?:morning|mornings)(?:\s*,?\s*daily)?\.?$/i.test(reply)
    ) {
      found.push("09:00");
    }
    if (
      /\b(?:in the evening|this evening|every evening|each evening|evenings)\b/i.test(
        text,
      ) ||
      /^(?:evening|evenings)(?:\s*,?\s*daily)?\.?$/i.test(reply)
    ) {
      found.push("19:00");
    }
    return found;
  }

  private extractPattern(text: string): ExtractedCyclePattern | undefined {
    if (/\b(?:daily|every day|each day)\b/i.test(text)) return "daily";

    const every = new RegExp(
      String.raw`\bevery\s+(${Object.keys(WORD_NUMBERS).join("|")}|\d+)\s+days?\b`,
      "i",
    ).exec(text);
    if (every) {
      const count = parseCountToken(every[1]!);
      if (Number.isInteger(count) && count > 1) return { every: count };
    }

    const weekdayNames: ReadonlyArray<readonly [RegExp, string]> = [
      [/\b(?:mon(?:day)?s?)\b/i, "Mon"],
      [/\b(?:tue(?:s(?:day)?)?s?)\b/i, "Tue"],
      [/\b(?:wed(?:nesday)?s?)\b/i, "Wed"],
      [/\b(?:thu(?:r(?:s(?:day)?)?)?s?)\b/i, "Thu"],
      [/\b(?:fri(?:day)?s?)\b/i, "Fri"],
      [/\b(?:sat(?:urday)?s?)\b/i, "Sat"],
      [/\b(?:sun(?:day)?s?)\b/i, "Sun"],
    ];
    const days = weekdayNames
      .filter(([pattern]) => pattern.test(text))
      .map(([, day]) => day);
    return days.length > 0 ? { days } : undefined;
  }

  private extractWindow(text: string): ExtractedCycleWindow | undefined {
    const numToken = String.raw`(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)`;
    const regex = new RegExp(
      String.raw`\b(${numToken})\s*(weeks?|wks?|days?)\s+on\s*(?:,|\/|\band\b|-)?\s*(${numToken})\s*(weeks?|wks?|days?)\s+off\b`,
      "i",
    );
    const match = regex.exec(text);
    if (!match) return undefined;
    const onCount = parseCountToken(match[1]!);
    const onUnitIsWeeks = /^w/i.test(match[2]!);
    const offCount = parseCountToken(match[3]!);
    const offUnitIsWeeks = /^w/i.test(match[4]!);
    if (onCount < 1 || offCount < 1) return undefined;
    return {
      on: onUnitIsWeeks ? onCount * 7 : onCount,
      off: offUnitIsWeeks ? offCount * 7 : offCount,
      hadWeeks: onUnitIsWeeks || offUnitIsWeeks,
    };
  }

  private extractSyringeUnits(text: string): number | undefined {
    const regex = /\b(\d+(?:\.\d+)?)\s*(?:u-?100\s+)?(?:syringe\s+)?units?\b/i;
    const match = regex.exec(text);
    if (!match) return undefined;
    const val = Number(match[1]);
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }

  private extractInlineMix(text: string): ExtractedInlineMix | undefined {
    const directRegex =
      /\b(\d+(?:\.\d+)?)\s*mg\s*(?:vial\s*)?(?:in|\/|with|into|,?\s*(?:and\s+)?reconstituted\s+(?:in|with)|,\s*)\s*(\d+(?:\.\d+)?)\s*(?:ml|cc)\b/i;
    const match =
      directRegex.exec(text) ??
      /\b(\d+(?:\.\d+)?)\s*mg\s+vial\b[^.\n]{0,32}?\b(\d+(?:\.\d+)?)\s*(?:ml|cc)\b/i.exec(
        text,
      );
    if (!match) return undefined;
    const vialMg = Number(match[1]);
    const diluentMl = Number(match[2]);
    if (
      !Number.isFinite(vialMg) ||
      vialMg <= 0 ||
      !Number.isFinite(diluentMl) ||
      diluentMl <= 0
    ) {
      return undefined;
    }
    return { vialMg, diluentMl };
  }

  private containsMassDose(text: string): boolean {
    const withoutMix = text
      .replace(
        /\b\d+(?:\.\d+)?\s*mg\s*(?:vial\s*)?(?:in|\/|with|into|,?\s*(?:and\s+)?reconstituted\s+(?:in|with)|,\s*)\s*\d+(?:\.\d+)?\s*(?:ml|cc)\b/gi,
        " ",
      )
      .replace(
        /\b\d+(?:\.\d+)?\s*mg\s+vial\b[^.\n]{0,32}?\b\d+(?:\.\d+)?\s*(?:ml|cc)\b/gi,
        " ",
      );
    return /(?:^|[^\w])\d+(?:\.\d+)?\s*(?:mg|mcg|iu)\b/i.test(withoutMix);
  }

  private extractMassDose(text: string): ExtractedMassDose | undefined {
    const withoutMix = text
      .replace(
        /\b\d+(?:\.\d+)?\s*mg\s*(?:vial\s*)?(?:in|\/|with|into|,?\s*(?:and\s+)?reconstituted\s+(?:in|with)|,\s*)\s*\d+(?:\.\d+)?\s*(?:ml|cc)\b/gi,
        " ",
      )
      .replace(
        /\b\d+(?:\.\d+)?\s*mg\s+vial\b[^.\n]{0,32}?\b\d+(?:\.\d+)?\s*(?:ml|cc)\b/gi,
        " ",
      );
    const match = /(?:^|[^\w])(\d+(?:\.\d+)?)\s*(mg|mcg|iu)\b/i.exec(
      withoutMix,
    );
    if (!match) return undefined;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) return undefined;
    const unit = match[2]!.toLowerCase();
    return {
      amount,
      unit: unit === "iu" ? "IU" : (unit as "mg" | "mcg"),
    };
  }
}
