import type { CallLog } from '@eara/prompts';
import { earaPrompts } from '@llm/setup/prompts.ts';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';

// The AI SDK's own mock models: the real generateText / embedMany code runs, only
// the provider HTTP call is replaced. No network.

const usage = (input: number, output: number) => ({
  inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: output, text: output, reasoning: 0 },
});

/** A language model that answers every call with this text (normally JSON). */
export function replyingModel(text: string) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async () => ({
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: usage(120, 30),
      warnings: [],
    }),
  });
}

export const replyingJson = (value: unknown) => replyingModel(JSON.stringify(value));

/** A language model giving these JSON replies in turn, the last one from then on. */
export function replyingJsonInTurn(...values: unknown[]) {
  let call = 0;
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async () => {
      const value = values[Math.min(call, values.length - 1)];
      call += 1;
      return {
        content: [{ type: 'text', text: JSON.stringify(value) }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: usage(120, 30),
        warnings: [],
      };
    },
  });
}

/**
 * An embedding model returning vectors of the given size, each filled with its
 * input's length (so tests can tell which vector belongs to which text), plus
 * `extra` unrequested vectors.
 */
export function embeddingModel(size: number, extra = 0) {
  return new MockEmbeddingModelV4({
    modelId: 'mock-embedding',
    doEmbed: async ({ values }) => ({
      embeddings: Array.from({ length: values.length + extra }, (_, index) =>
        Array.from({ length: size }, () => values[index]?.length ?? 0),
      ),
      usage: { tokens: values.length * 10 },
      warnings: [],
    }),
  });
}

/** A language model that calls these tools, every time it's asked. */
export function callingTools(...calls: Array<{ id: string; name: string; input: unknown }>) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async () => ({
      content: calls.map((call) => ({
        type: 'tool-call' as const,
        toolCallId: call.id,
        toolName: call.name,
        input: JSON.stringify(call.input),
      })),
      finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
      usage: usage(120, 30),
      warnings: [],
    }),
  });
}

/** Collects log entries so tests can check what is (and is not) logged. */
export function captureLogs() {
  const entries: CallLog[] = [];
  return {
    entries,
    prompts: earaPrompts({ log: (entry: CallLog) => entries.push(entry), prices: {} }),
  };
}
