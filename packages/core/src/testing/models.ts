import type { Answerer, AnswerInput, AnswerOutput } from '../ports/models/answerer.ts';
import type { ExtractionInput, ExtractionOutput, Extractor } from '../ports/models/extractor.ts';
import type { QueryPlan, QueryPlanner } from '../ports/models/planner.ts';
import type { ResolveInput, ResolveOutput, Resolver } from '../ports/models/resolver.ts';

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

export function fakeQueryPlanner(
  respond: (question: string, now: Date) => QueryPlan,
  version = 'plan@fake',
): QueryPlanner {
  return { version, plan: async (question, now) => respond(question, now) };
}

export function fakeAnswerer(
  respond: (input: AnswerInput) => AnswerOutput,
  version = 'answer@fake',
): Answerer {
  return { version, answer: async (input) => respond(input) };
}
