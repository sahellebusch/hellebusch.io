import { randomUUID } from "node:crypto";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { weekdays, type Input, type Operation } from "@house/contract";

function call<K extends Operation>(toolName: K, input: Input<K>) {
  return {
    type: "tool-call" as const,
    toolCallId: randomUUID(),
    toolName,
    input: JSON.stringify(input),
  };
}

// Deliberately constrained, offline grammar. Never guess at an unparsed clause.
function parse(text: string) {
  const s = text
    .trim()
    .replace(/[.?!]$/, "")
    .replace(/^please /i, "")
    .replace(/\s+/g, " ");
  if (
    /^(show|list|view|what(?:'s| are| is)?|review)\b.*\b(settings|schedules?|cycles?|reminders?|preferences|time zone|clock)\b/i.test(
      s,
    )
  )
    return call("getSettings", {});
  let match = s.match(
    /^(?:call me|(?:change|set) (?:my )?(?:display )?name to) (.+)$/i,
  );
  if (match) return call("updatePreferences", { displayName: match[1] });
  match = s.match(/^(?:set|change|switch) (?:my )?time ?zone (?:to )?(\S+)$/i);
  if (match) return call("updatePreferences", { timeZone: match[1] });
  match = s.match(
    /^(?:use|switch to|set (?:my )?clock to) (?:a )?(12|24)[- ]?h(?:our)?(?: (?:clock|time))?$/i,
  );
  if (match)
    return call("updatePreferences", {
      clock: match[1] === "24" ? "24h" : "12h",
    });
  match = s.match(
    /^(enable|disable|turn on|turn off|pause|resume|mute|unmute|set)? ?(?:my )?(all|dose due|due|missed dose|missed|cycle ending|cycle off)? ?reminders?(?: (on|off))?$/i,
  );
  if (match && !!match[1] !== !!match[3] && match[1]?.toLowerCase() !== "set") {
    const value = /^(on|enable|turn on|resume|unmute)$/i.test(
      match[1] || match[3],
    );
    const kind = match[2]?.toLowerCase();
    if (!kind || kind === "all")
      return call("updateReminders", {
        doseDue: value,
        doseMissed: value,
        cycleEnding: value,
        cycleOff: value,
      });
    const key = kind.includes("missed")
      ? "doseMissed"
      : kind === "cycle ending"
        ? "cycleEnding"
        : kind === "cycle off"
          ? "cycleOff"
          : "doseDue";
    return call("updateReminders", { [key]: value });
  }
  match = s.match(
    /^(?:end|remove|stop) (?:my )?(?:schedule |cycle )?(.+?)(?: schedule| cycle)?$/i,
  );
  if (match) return call("endCycle", { name: match[1] });
  match = s.match(
    /^(?:schedule|move|set|change|update|add|start) (?:my )?(.+?)(?: schedule| cycle)? (?:to )?((?:daily|weekdays|weekends|every |on |at |starting |until |no end date|continuous|\d).*)$/i,
  );
  if (!match) return;
  const input: Input<"saveCycle"> = { name: match[1] };
  let rest = match[2];
  while (rest) {
    const take = (pattern: RegExp) => {
      const m = rest.match(pattern);
      if (m) rest = rest.slice(m[0].length).replace(/^,?\s*(?:and )?/i, "");
      return m;
    };
    let part;
    if (take(/^daily\b/i)) input.pattern = "daily";
    else if (take(/^weekdays\b/i))
      input.pattern = { days: weekdays.slice(0, 5) };
    else if (take(/^weekends\b/i)) input.pattern = { days: weekdays.slice(5) };
    else if ((part = take(/^every (\d+) days?\b/i)))
      input.pattern = { every: Number(part[1]) };
    else if (
      (part = take(
        /^on ((?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\b(?:,? (?:and )?)?)+)/i,
      ))
    ) {
      const days = part[1].trim().split(/,?\s+(?:and )?/i);
      input.pattern = {
        days: days.map((d) =>
          weekdays.find((w) => d.toLowerCase().startsWith(w.toLowerCase()))!,
        ),
      };
    } else if (
      (part = take(
        /^(\d+) (days?|weeks?) on,? (?:and )?(\d+) (days?|weeks?) off\b/i,
      ))
    ) {
      const length = (n: string, unit: string) =>
        Number(n) * (/^week/i.test(unit) ? 7 : 1);
      input.window = {
        on: length(part[1], part[2]),
        off: length(part[3], part[4]),
      };
    } else if (take(/^continuous\b/i)) input.window = null;
    else if (take(/^no end date\b/i)) input.end = null;
    else if ((part = take(/^(starting|until) (\d{4}-\d{2}-\d{2})\b/i)))
      input[part[1].toLowerCase() === "starting" ? "start" : "end"] = part[2];
    else if (
      (part = take(/^(?:at )?(\d{1,2})(?::(\d{2}))?(?:\s?(am|pm))?\b/i))
    ) {
      let h = Number(part[1]);
      if (part[3]) {
        if (h < 1 || h > 12) return;
        h = (h % 12) + (/pm/i.test(part[3]) ? 12 : 0);
      } else if (!part[2]) return;
      (input.times ??= []).push(
        `${String(h).padStart(2, "0")}:${part[2] ?? "00"}`,
      );
    } else return;
  }
  return call("saveCycle", input);
}

export const offlineModel: LanguageModelV4 = {
  specificationVersion: "v4",
  provider: "household",
  modelId: "local-commands",
  supportedUrls: {},
  async doGenerate({ prompt }) {
    const message = prompt.at(-1);
    const part = message?.role === "user" ? message.content[0] : undefined;
    const result = part?.type === "text" ? parse(part.text) : undefined;
    return {
      content: result ? [result] : [],
      finishReason: { unified: result ? "tool-calls" : "stop", raw: undefined },
      usage: {
        inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 0, text: 0, reasoning: 0 },
      },
      warnings: [],
    };
  },
  async doStream() {
    throw new Error("Only single-step generation is supported.");
  },
};
