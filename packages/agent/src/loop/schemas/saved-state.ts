import type { ChatMessage, TracedStep } from '@eara/core';
import { AgentOutcome, Receipt, SensitiveKind } from '@eara/core';
import type { Spent } from '@eara/runtime';
import { z } from 'zod';
import { AnswerInput } from '../../tools/run/finish.ts';
import type { Finish, MachineState } from '../machine.ts';
import type { EvidenceItem } from '../types/answer.ts';
import type { Goal } from '../types/goal.ts';
import type { RunChecks } from '../types/guardrails.ts';
import type { PendingChange, Progress } from '../types/state.ts';
import type { Trace } from '../types/trace.ts';

// What a saved run looks like. Each schema is checked against the type it restores, so
// TypeScript complains when the two no longer match.

/** Raise this when the saved shape changes. Runs saved with another version start over. */
export const CHECKPOINT_VERSION = 6;

const SavedDate = z.iso.datetime().transform((text) => new Date(text));

// ---- The conversation

const Call = z.object({ id: z.string(), name: z.string(), input: z.unknown() });

const Result = z.object({
  callId: z.string(),
  name: z.string(),
  output: z.string(),
  isError: z.boolean(),
  brief: z.string().exactOptional(),
});

const Message = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), content: z.string() }),
  z.object({ role: z.literal('assistant'), toolCalls: z.array(Call) }),
  z.object({ role: z.literal('tool'), results: z.array(Result) }),
]) satisfies z.ZodType<ChatMessage>;

// ---- Where the run is

const NextStep = z.object({ phase: z.literal('step'), finishOnly: z.boolean() });

const SavedFinish = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('answer'), input: AnswerInput, callId: z.string() }),
  z.object({ kind: z.literal('reply'), text: z.string() }),
  z.object({ kind: z.literal('introduce') }),
  z.object({ kind: z.literal('follow_up'), who: z.string().nullable() }),
  z.object({ kind: z.literal('out_of_budget') }),
  z.object({ kind: z.literal('clarify'), question: z.string(), callId: z.string() }),
  z.object({
    kind: z.literal('approve'),
    operationId: z.string(),
    callId: z.string(),
    description: z.string(),
  }),
  z.object({ kind: z.literal('declined') }),
  z.object({ kind: z.literal('escalate'), failed: z.literal('model'), resumeAt: NextStep }),
]) satisfies z.ZodType<Finish>;

const Machine = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('intake') }),
  NextStep,
  z.object({ phase: z.literal('act'), calls: z.array(Call) }),
  z.object({ phase: z.literal('evaluate') }),
  z.object({ phase: z.literal('finish'), finish: SavedFinish }),
  z.object({ phase: z.literal('completed'), outcome: AgentOutcome }),
  z.object({ phase: z.literal('failed') }),
  z.object({
    phase: z.literal('waiting'),
    for: z.literal('input'),
    reason: z.enum(['clarify', 'escalate', 'approve']),
    resumeAt: NextStep,
    outcome: AgentOutcome,
  }),
]) satisfies z.ZodType<MachineState>;

// ---- What it found

const KeptItem = z.object({
  type: z.enum(['live', 'said', 'web']),
  id: z.string(),
  text: z.string(),
});

const SavedEntry = z.object({
  ref: z.string(),
  item: z.union([Receipt, KeptItem]).nullable(),
}) satisfies z.ZodType<EvidenceItem>;

// ---- What it did and spent

const ModelStep = z.object({
  kind: z.literal('model'),
  startedAt: SavedDate,
  latencyMs: z.number(),
  inputTokens: z.number(),
  // A run paused before we counted them has none.
  cachedInputTokens: z.number().default(0),
  outputTokens: z.number(),
  costUsd: z.number().nullable(),
  calls: z.array(z.object({ name: z.string(), input: z.unknown() })),
  contextTokens: z.number(),
  shortened: z.number(),
});

const ToolStep = z.object({
  kind: z.literal('tool'),
  startedAt: SavedDate,
  latencyMs: z.number(),
  tool: z.string(),
  input: z.unknown(),
  output: z.string().nullable(),
  found: z.number(),
  receiptIds: z.array(z.string()),
  errorCode: z.string().nullable(),
  cached: z.boolean(),
  retries: z.number(),
});

const Transition = z.object({
  kind: z.literal('state'),
  startedAt: SavedDate,
  latencyMs: z.number(),
  from: z.string(),
  to: z.string(),
  reason: z.string(),
});

const Step = z.discriminatedUnion('kind', [
  ModelStep,
  ToolStep,
  Transition,
]) satisfies z.ZodType<TracedStep>;

const SavedTrace = z.object({
  steps: z.array(Step),
  modelSteps: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  costUsd: z.number().nullable(),
}) satisfies z.ZodType<Trace>;

const SavedSpent = z.object({
  steps: z.number(),
  toolCalls: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  costUsd: z.number().nullable(),
  retries: z.number(),
}) satisfies z.ZodType<Spent>;

// ---- How far it got

const SavedGoal = z.object({
  text: z.string(),
  parts: z.array(z.object({ id: z.string(), text: z.string() })),
}) satisfies z.ZodType<Goal>;

const SavedProgress = z.object({
  stepsWithoutProgress: z.number(),
  stalls: z.number(),
  tried: z.array(Call),
  noted: z.boolean(),
}) satisfies z.ZodType<Progress>;

const SavedPending = z.object({
  operationId: z.string(),
  callId: z.string(),
  tool: z.string(),
}) satisfies z.ZodType<PendingChange>;

const SavedChecks = z.object({
  removed: z.array(SensitiveKind),
  hidden: z.number(),
  flagged: z.number(),
  unchecked: z.number(),
}) satisfies z.ZodType<RunChecks>;

/** Saved beside the state, for a run that may change nothing without a yes. */
export const AsksFirst = z.object({ asksFirst: z.literal(true) });
export type AsksFirst = z.infer<typeof AsksFirst>;

export const SavedState = z.object({
  version: z.literal(CHECKPOINT_VERSION),
  startedAt: SavedDate,
  machine: Machine,
  messages: z.array(Message),
  /** The evidence. Saved runs already use this name. */
  ledger: z.array(SavedEntry),
  trace: SavedTrace,
  spent: SavedSpent,
  goal: SavedGoal.nullable(),
  progress: SavedProgress,
  repairs: z.number(),
  clarifications: z.number(),
  pending: SavedPending.nullable(),
  fallback: SavedFinish.nullable(),
  checks: SavedChecks,
});
