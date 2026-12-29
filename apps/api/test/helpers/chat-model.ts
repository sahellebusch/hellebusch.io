import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type {
  LanguageModelV4CallOptions,
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";

type MockChatModelOptions = NonNullable<
  ConstructorParameters<typeof MockLanguageModelV4>[0]
>;

export function mockChatModel(options: MockChatModelOptions = {}) {
  const generate = options.doGenerate;
  let streamIndex = 0;
  return new MockLanguageModelV4({
    ...options,
    doStream:
      options.doStream ??
      (async (call: LanguageModelV4CallOptions) => {
        const result = await nextGenerateResult(generate, call, streamIndex);
        streamIndex += 1;
        return {
          stream: simulateReadableStream({
            chunks: generateResultToStream(result),
            initialDelayInMs: null,
            chunkDelayInMs: null,
          }),
        };
      }),
  });
}

async function nextGenerateResult(
  generate: MockChatModelOptions["doGenerate"],
  call: LanguageModelV4CallOptions,
  index: number,
): Promise<LanguageModelV4GenerateResult> {
  if (typeof generate === "function") return generate(call);
  if (Array.isArray(generate)) {
    const result = generate[index];
    if (!result) throw new Error("No mock generate result");
    return result;
  }
  if (generate) return generate;
  throw new Error("No mock generate result");
}

function generateResultToStream(
  result: LanguageModelV4GenerateResult,
): LanguageModelV4StreamPart[] {
  const chunks: LanguageModelV4StreamPart[] = [
    { type: "stream-start", warnings: result.warnings ?? [] },
  ];
  for (const part of result.content) {
    if (part.type === "text") {
      const id = "text";
      chunks.push(
        { type: "text-start", id },
        { type: "text-delta", id, delta: part.text },
        { type: "text-end", id },
      );
      continue;
    }
    if (part.type === "reasoning") {
      const id = "reasoning";
      chunks.push(
        { type: "reasoning-start", id },
        { type: "reasoning-delta", id, delta: part.text },
        { type: "reasoning-end", id },
      );
      continue;
    }
    chunks.push(part);
  }
  chunks.push({
    type: "finish",
    usage: result.usage,
    finishReason: result.finishReason,
  });
  return chunks;
}
