import { jsonSchema } from "ai";
import { z } from "zod";

// xAI rejects JSON Schema Unicode property escapes (`\p{L}`), which the
// household name contract uses. Keep that regex for execute-time validation
// and omit it from the schema Grok sees.
function withoutUnsupportedPatterns(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUnsupportedPatterns);
  if (!value || typeof value !== "object") return value;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (
      key === "pattern" &&
      typeof child === "string" &&
      /\\[pP]\{/.test(child)
    ) {
      continue;
    }
    next[key] = withoutUnsupportedPatterns(child);
  }
  return next;
}

export function chatInputSchema(schema: z.ZodType) {
  return jsonSchema(
    withoutUnsupportedPatterns(z.toJSONSchema(schema)) as Parameters<
      typeof jsonSchema
    >[0],
    {
      validate: (value) => {
        const parsed = schema.safeParse(value);
        return parsed.success
          ? { success: true, value: parsed.data }
          : { success: false, error: parsed.error };
      },
    },
  );
}
