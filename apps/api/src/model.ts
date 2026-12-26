import { randomUUID } from "node:crypto";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4GenerateResult,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { weekdays } from "@house/contract";

export type ChatCall = { toolName: string; input: Record<string, unknown> };

const weekdayAlias: Record<string, (typeof weekdays)[number]> = {
  mon: "Mon",
  monday: "Mon",
  tue: "Tue",
  tues: "Tue",
  tuesday: "Tue",
  wed: "Wed",
  wednesday: "Wed",
  thu: "Thu",
  thur: "Thu",
  thurs: "Thu",
  thursday: "Thu",
  fri: "Fri",
  friday: "Fri",
  sat: "Sat",
  saturday: "Sat",
  sun: "Sun",
  sunday: "Sun",
};

const reminderAlias: Record<string, string> = {
  "dose due": "doseDue",
  "due dose": "doseDue",
  "missed dose": "doseMissed",
  "dose missed": "doseMissed",
  "cycle ending": "cycleEnding",
  "cycle end": "cycleEnding",
  "cycle off": "cycleOff",
};

const usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function clockTime(hour: number, minute: number, meridiem?: string) {
  if (minute > 59) return;
  let next = hour;
  if (meridiem) {
    if (hour < 1 || hour > 12) return;
    const pm = meridiem.toLowerCase().startsWith("p");
    next = hour % 12;
    if (pm) next += 12;
  } else if (hour > 23) return;
  return `${pad(next)}:${pad(minute)}`;
}

function parseTimes(message: string) {
  const times: string[] = [];
  const add = (value?: string) => {
    if (value && !times.includes(value)) times.push(value);
  };
  if (/\bnoon\b/i.test(message)) add("12:00");
  if (/\bmidnight\b/i.test(message)) add("00:00");
  for (const match of message.matchAll(
    /\b([01]?\d|2[0-3]):([0-5]\d)(?:\s*([ap]\.?m\.?))?\b/gi,
  ))
    add(clockTime(Number(match[1]), Number(match[2]), match[3]));
  for (const match of message.matchAll(
    /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap]\.?m\.?)\b/gi,
  ))
    add(clockTime(Number(match[1]), Number(match[2] ?? 0), match[3]));
  return times;
}

function parseDays(message: string) {
  const found: (typeof weekdays)[number][] = [];
  for (const match of message.matchAll(
    /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/gi,
  )) {
    const day = weekdayAlias[match[1].toLowerCase()];
    if (day && !found.includes(day)) found.push(day);
  }
  return found;
}

function cycleName(message: string) {
  const named = message.match(
    /\b(?:schedule|move|shift|set|change|update|stop|end)\s+(?:the\s+)?(?:schedule\s+)?["']?([\p{L}\d][\p{L}\d .'-]{0,47}?)["']?(?=\s+(?:to|on|at|every|daily|for|starting|until|with|schedule)\b|[.!?]?$)/iu,
  );
  return named?.[1]?.replace(/\s+schedule$/i, "").trim();
}

function itemCall(message: string): ChatCall | undefined {
  const match = message.match(
    /\b(?:save|add|create)\s+(?:a\s+)?peptide\s+(.+?)\s+(\d+(?:\.\d+)?)\s*(mg|mcg)\b/i,
  );
  if (!match) return;
  return {
    toolName: "saveItem",
    input: {
      name: match[1].trim(),
      defaultAmount: Number(match[2]),
      unit: match[3].toLowerCase(),
    },
  };
}

function mixCall(message: string): ChatCall | undefined {
  const match = message.match(
    /\b(?:save\s+)?(?:a\s+)?mix(?:\s+for)?\s+(.+?)\s+(\d+(?:\.\d+)?)\s*mg\s+in\s+(\d+(?:\.\d+)?)\s*ml\b/i,
  );
  if (!match) return;
  const beyond = message.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return {
    toolName: "saveMix",
    input: {
      item: match[1].trim(),
      vialMg: Number(match[2]),
      diluentMl: Number(match[3]),
      ...(beyond ? { beyondUseOn: beyond[1] } : {}),
    },
  };
}

function reminderCall(message: string): ChatCall | undefined {
  const enable = /\b(turn on|enable|allow)\b/i.test(message);
  const disable = /\b(turn off|disable)\b/i.test(message);
  if (enable === disable) return;
  if (!/\breminders?\b/i.test(message)) return;
  if (/\ball reminders\b/i.test(message))
    return {
      toolName: "updateReminders",
      input: {
        doseDue: enable,
        doseMissed: enable,
        cycleEnding: enable,
        cycleOff: enable,
      },
    };
  const key = Object.entries(reminderAlias).find(([label]) =>
    message.toLowerCase().includes(label),
  )?.[1];
  if (!key) return;
  return { toolName: "updateReminders", input: { [key]: enable } };
}

function preferenceCall(message: string): ChatCall | undefined {
  const input: Record<string, unknown> = {};
  if (/\b24[-\s]?hour\b/i.test(message)) input.clock = "24h";
  else if (/\b12[-\s]?hour\b/i.test(message)) input.clock = "12h";
  const zone = message.match(
    /\b(?:time\s*zone|timezone)\s+(?:to\s+)?([A-Za-z]+(?:\/[A-Za-z0-9_+\-]+)+)\b/,
  );
  if (zone) input.timeZone = zone[1];
  const named = message.match(
    /\b(?:call me|display name(?:\s+to)?|my name(?:\s+to)?)\s+["']?([\p{L}\d][\p{L}\d .'-]{0,47})["']?/iu,
  );
  if (named) input.displayName = named[1].trim();
  if (!Object.keys(input).length) return;
  return { toolName: "updatePreferences", input };
}

function cycleCall(message: string): ChatCall | undefined {
  if (
    /\b(?:end|stop|remove)\b/i.test(message) &&
    /\bschedule\b/i.test(message)
  ) {
    const name =
      cycleName(message) ||
      message.match(
        /\b(?:end|stop|remove)\s+(?:the\s+)?(?:schedule\s+)?["']?([\p{L}\d][\p{L}\d .'-]{0,47}?)["']?(?:\s+schedule)?[.!?]?$/iu,
      )?.[1];
    if (!name) return;
    return { toolName: "endCycle", input: { name: name.trim() } };
  }
  if (
    !/\b(schedule|move|shift|set|change|update)\b/i.test(message) ||
    /\b(clock|time\s*zone|timezone|reminder|peptide|mix)\b/i.test(message)
  )
    return;
  const name = cycleName(message);
  if (!name) return;
  const input: Record<string, unknown> = { name };
  const times = parseTimes(message);
  if (times.length) input.times = times;
  const every = message.match(/\bevery\s+(\d+)\s+days?\b/i);
  const days = parseDays(message);
  if (every) input.pattern = { every: Number(every[1]) };
  else if (days.length) input.pattern = { days };
  else if (/\bdaily\b/i.test(message)) input.pattern = "daily";
  const window = message.match(
    /\b(\d+)\s+days?\s+on(?:,|\s+and)?\s+(\d+)\s+days?\s+off\b/i,
  );
  if (window) input.window = { on: Number(window[1]), off: Number(window[2]) };
  else if (/\bcontinuous\b/i.test(message)) input.window = null;
  const dates = message.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  if (/\bstarting\b/i.test(message) && dates[0]) input.start = dates[0];
  if (/\b(?:until|through|ending)\b/i.test(message) && dates.at(-1))
    input.end = dates.at(-1);
  if (/\bno end date\b/i.test(message)) input.end = null;
  if (Object.keys(input).length === 1) return;
  return { toolName: "saveCycle", input };
}

function settingsCall(message: string): ChatCall | undefined {
  if (
    /\b(show|list|get|what(?:'s| are)|read)\b/i.test(message) &&
    /\b(settings|preferences|schedules|reminders)\b/i.test(message)
  )
    return { toolName: "getSettings", input: {} };
}

export function interpretChat(message: string): ChatCall | undefined {
  const calls = [
    settingsCall(message),
    itemCall(message),
    mixCall(message),
    reminderCall(message),
    preferenceCall(message),
    cycleCall(message),
  ].filter((call): call is ChatCall => Boolean(call));
  return calls.length === 1 ? calls[0] : undefined;
}

function userText(prompt: LanguageModelV4Prompt) {
  const user = prompt.find((message) => message.role === "user");
  if (!user || user.role !== "user") return "";
  return user.content
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join(" ")
    .trim();
}

function generateResult(
  call: ChatCall | undefined,
): LanguageModelV4GenerateResult {
  if (!call)
    return {
      content: [{ type: "text", text: "" }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
    };
  return {
    content: [
      {
        type: "tool-call",
        toolCallId: randomUUID(),
        toolName: call.toolName,
        input: JSON.stringify(call.input),
      },
    ],
    finishReason: { unified: "tool-calls", raw: undefined },
    usage,
    warnings: [],
  };
}

export class HouseholdChatModel implements LanguageModelV4 {
  readonly specificationVersion = "v4" as const;
  readonly provider = "household";
  readonly modelId = "household-chat";
  readonly supportedUrls = {};

  async doGenerate(options: LanguageModelV4CallOptions) {
    return generateResult(interpretChat(userText(options.prompt)));
  }

  async doStream(options: LanguageModelV4CallOptions) {
    const result = await this.doGenerate(options);
    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      start(controller) {
        controller.enqueue({ type: "stream-start", warnings: result.warnings });
        for (const part of result.content) {
          if (part.type === "text") {
            const id = randomUUID();
            controller.enqueue({ type: "text-start", id });
            controller.enqueue({ type: "text-delta", id, delta: part.text });
            controller.enqueue({ type: "text-end", id });
          } else if (part.type === "tool-call") controller.enqueue(part);
        }
        controller.enqueue({
          type: "finish",
          usage: result.usage,
          finishReason: result.finishReason,
        });
        controller.close();
      },
    });
    return { stream };
  }
}

export function remoteModel() {
  const baseURL = process.env.CHAT_BASE_URL || process.env.OLLAMA_BASE_URL;
  if (!baseURL) return;
  const apiKey = process.env.CHAT_API_KEY;
  return createOpenAICompatible({
    name: process.env.CHAT_BASE_URL ? "chat" : "ollama",
    baseURL,
    ...(apiKey ? { apiKey } : {}),
  })(process.env.CHAT_MODEL || process.env.OLLAMA_MODEL || "qwen3:4b-instruct");
}

export function householdModel(): LanguageModelV4 {
  return remoteModel() ?? new HouseholdChatModel();
}
