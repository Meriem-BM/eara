import {
  type ChatModel,
  type Confirmation,
  type ConfirmationInput,
  type ConfirmationReader,
  EMBEDDING_DIMS,
  type Embedder,
  type ExtractionInput,
  type ExtractionOutput,
  type Extractor,
  type FollowUpChoice,
  type FollowUpChoiceInput,
  type FollowUpInput,
  type FollowUpPlan,
  type QueryPlan,
  type ResolveInput,
  type ResolveOutput,
  type Resolver,
  type StepInput,
} from '@eara/core';
import { z } from 'zod';

// Each fake answers through a function the test supplies, typically returning a
// recorded model output for the given input. Outputs are typed, so a fake can
// never return something a real adapter's Zod parse would reject at the type level.

export function fakeExtractor(
  respond: (input: ExtractionInput) => ExtractionOutput,
  version = 'extract@fake',
): Extractor {
  return { version, extract: async (input) => respond(input) };
}

export function fakeResolver(
  respond: (input: ResolveInput) => ResolveOutput,
  version = 'resolve@fake',
): Resolver {
  return { version, classify: async (input) => respond(input) };
}

/**
 * Bag-of-words embedding: each lowercased word is hashed (FNV-1a) into one of 768
 * buckets, then the vector is L2-normalised. Texts sharing words get a positive
 * cosine similarity, so retrieval tests behave plausibly without a model.
 */
export function fakeEmbedder(): Embedder {
  return {
    version: 'embed@fake',
    dims: EMBEDDING_DIMS,
    embed: async (texts) => texts.map(embedText),
  };
}

function embedText(text: string): Float32Array {
  const vector = new Float32Array(EMBEDDING_DIMS);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const bucket = fnv1a(word) % EMBEDDING_DIMS;
    vector[bucket] = (vector[bucket] ?? 0) + 1;
  }
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A search plan with nothing set but the search words. A test overrides what it needs. */
export const plan = (searchText: string, overrides: Partial<QueryPlan> = {}): QueryPlan => ({
  searchText,
  entities: [],
  people: [],
  kinds: [],
  timeRef: {},
  wantsHistory: false,
  wantsWording: false,
  ...overrides,
});

type ScriptedCalls = Array<{ name: string; input: unknown }>;

/** One step's tool calls, fixed or worked out from what the model is shown. */
export type ScriptedStep = ScriptedCalls | ((input: StepInput) => ScriptedCalls);

const ToolOutput = z.object({ items: z.array(z.object({ ref: z.string(), text: z.string() })) });

/** Looks in memory for `quote`, then answers citing the first item that has it, or abstains. */
export const citing =
  (answer: string, quote: string) =>
  (input: StepInput): ScriptedCalls => {
    const results = input.messages.flatMap((m) => (m.role === 'tool' ? m.results : []));
    if (results.length === 0) return [{ name: 'search_memory', input: { query: quote } }];
    const found = results.flatMap(
      ({ output }) => ToolOutput.safeParse(JSON.parse(output)).data?.items ?? [],
    );
    const item = found.find(({ text }) => text.includes(quote));
    return [
      {
        name: 'answer',
        input:
          item === undefined
            ? { answer: '', abstained: true, citations: [] }
            : { answer, abstained: false, citations: [{ ref: item.ref, quote }] },
      },
    ];
  };

/**
 * A chat model that makes these calls step by step (the last step from then on), and
 * keeps a copy of what it was given at each step.
 */
export function scriptedChat(...steps: ScriptedStep[]): { model: ChatModel; inputs: StepInput[] } {
  const inputs: StepInput[] = [];
  const model: ChatModel = {
    version: 'agent@fake',
    step: async (input) => {
      const index = inputs.length;
      inputs.push({ ...input, messages: [...input.messages] });
      const step = steps[Math.min(index, steps.length - 1)] ?? [];
      const calls = typeof step === 'function' ? step(input) : step;
      return {
        toolCalls: calls.map((call, position) => ({ id: `call-${index}-${position}`, ...call })),
        inputTokens: 100,
        cachedInputTokens: 0,
        outputTokens: 20,
        costUsd: 0.001,
      };
    },
  };
  return { model, inputs };
}

/** A reply reader that reads every reply one way (or fails), and keeps what it was given. */
export function fakeConfirmationReader(reading: Confirmation | Error): {
  reader: ConfirmationReader;
  heard: ConfirmationInput[];
} {
  const heard: ConfirmationInput[] = [];
  const reader: ConfirmationReader = {
    version: 'confirmation@fake',
    read: async (input) => {
      heard.push(input);
      if (reading instanceof Error) throw reading;
      return reading;
    },
  };
  return { reader, heard };
}

/** A follow-up writer that gives these plans in turn, and a chooser that takes the first draft. */
export function fakeFollowUps(
  plans: readonly FollowUpPlan[],
  choice: FollowUpChoice = { best: 0, missing: null },
) {
  const written: FollowUpInput[] = [];
  const read: FollowUpChoiceInput[] = [];
  const followUps = {
    writer: {
      version: 'follow-up@fake',
      write: async (input: FollowUpInput) => {
        const plan = plans[Math.min(written.length, plans.length - 1)];
        if (plan === undefined) throw new Error('no plan to give');
        written.push(input);
        return plan;
      },
    },
    chooser: {
      version: 'follow-up-choice@fake',
      choose: async (input: FollowUpChoiceInput) => {
        read.push(input);
        return choice;
      },
    },
  };
  return { followUps, written, read };
}

/** A plan with these drafts, none of which promises anything. */
export const drafting = (...texts: string[]): FollowUpPlan => ({
  worthSending: true,
  reason: 'It settles the date.',
  drafts: texts.map((text) => ({ text, promises: [] })),
});
