import type { AgentCheckpoint, ChatMessage, TracedStep } from '@eara/core';
import { AgentOutcome, Receipt } from '@eara/core';
import { z } from 'zod';
import { AnswerInput } from '../../tools/run/finish.ts';
import { restoreLedger } from '../answer/ledger.ts';
import type { MachineState } from '../machine.ts';
import type { RunState } from './run-state.ts';

// A run's state as JSON, to save at every transition and read back to resume. What a
// calendar showed is never in it: its results are replaced by a note, its refs saved
// empty. Read back with Zod, as anything from the database; a checkpoint of another
// version, or one that doesn't parse, is no checkpoint, and the run starts over.

export const CHECKPOINT_VERSION = 5;
export const CHECKPOINT_TTL_MS = 24 * 60 * 60_000;

export const CALENDAR_NOT_KEPT =
  '{"note":"A calendar was read here. It is not kept; read it again if you need it."}';

const When = z.iso.datetime().transform((text) => new Date(text));
const Json = z.unknown();

const Call = z.object({ id: z.string(), name: z.string(), input: Json });
const Message = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), content: z.string() }),
  z.object({ role: z.literal('assistant'), toolCalls: z.array(Call) }),
  z.object({
    role: z.literal('tool'),
    results: z.array(
      z.object({
        callId: z.string(),
        name: z.string(),
        output: z.string(),
        isError: z.boolean(),
        // Saved before results had a shorter form: kept whole, then.
        brief: z.string().optional(),
      }),
    ),
  }),
]);

const Finish = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('answer'), input: AnswerInput, callId: z.string() }),
  z.object({ kind: z.literal('reply'), text: z.string() }),
  z.object({ kind: z.literal('no_reply') }),
  z.object({ kind: z.literal('introduce') }),
  z.object({ kind: z.literal('out_of_budget') }),
  z.object({ kind: z.literal('clarify'), question: z.string(), callId: z.string() }),
  z.object({ kind: z.literal('declined') }),
  z.object({
    kind: z.literal('approve'),
    operationId: z.string(),
    callId: z.string(),
    description: z.string(),
  }),
  z.object({
    kind: z.literal('escalate'),
    failed: z.literal('model'),
    resumeAt: z.object({ phase: z.literal('step'), finishOnly: z.boolean() }),
  }),
]);

const Machine = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('intake') }),
  z.object({ phase: z.literal('step'), finishOnly: z.boolean() }),
  z.object({ phase: z.literal('act'), calls: z.array(Call) }),
  z.object({ phase: z.literal('evaluate') }),
  z.object({ phase: z.literal('finish'), finish: Finish }),
  z.object({ phase: z.literal('completed'), outcome: AgentOutcome }),
  z.object({ phase: z.literal('failed') }),
  z.object({
    phase: z.literal('waiting'),
    for: z.literal('input'),
    reason: z.enum(['clarify', 'escalate', 'approve']),
    resumeAt: z.object({ phase: z.literal('step'), finishOnly: z.boolean() }),
    outcome: AgentOutcome,
  }),
]) satisfies z.ZodType<MachineState>;

const Item = z.union([
  Receipt,
  z.object({ type: z.literal('live'), id: z.string(), text: z.string() }),
]);

const Step = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('model'),
    startedAt: When,
    latencyMs: z.number(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    costUsd: z.number().nullable(),
    calls: z.array(z.object({ name: z.string(), input: Json })),
    // Saved before the context was measured: nothing was shortened then.
    contextTokens: z.number().default(0),
    shortened: z.number().default(0),
  }),
  z.object({
    kind: z.literal('tool'),
    startedAt: When,
    latencyMs: z.number(),
    tool: z.string(),
    input: Json,
    output: z.string().nullable(),
    found: z.number(),
    receiptIds: z.array(z.string()),
    errorCode: z.string().nullable(),
    cached: z.boolean(),
    retries: z.number(),
  }),
  z.object({
    kind: z.literal('state'),
    startedAt: When,
    latencyMs: z.number(),
    from: z.string(),
    to: z.string(),
    reason: z.string(),
  }),
]);

const Saved = z.object({
  version: z.literal(CHECKPOINT_VERSION),
  startedAt: When,
  machine: Machine,
  messages: z.array(Message),
  ledger: z.array(z.object({ ref: z.string(), item: Item.nullable() })),
  trace: z.object({
    steps: z.array(Step),
    modelSteps: z.number(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    costUsd: z.number().nullable(),
  }),
  spent: z.object({
    steps: z.number(),
    toolCalls: z.number(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    costUsd: z.number().nullable(),
    retries: z.number(),
  }),
  goal: z
    .object({ text: z.string(), parts: z.array(z.object({ id: z.string(), text: z.string() })) })
    .nullable(),
  progress: z.object({
    stepsWithoutProgress: z.number(),
    stalls: z.number(),
    tried: z.array(Call),
    noted: z.boolean(),
  }),
  repairs: z.number(),
  clarifications: z.number(),
  pending: z.object({ operationId: z.string(), callId: z.string(), tool: z.string() }).nullable(),
  fallback: Finish.nullable(),
  checks: z
    .object({
      removed: z.array(z.enum(['private_key', 'api_key', 'token', 'card', 'iban', 'password'])),
      hidden: z.number(),
      flagged: z.number(),
    })
    .default({ removed: [], hidden: 0, flagged: 0 }),
});

export function toCheckpoint(state: RunState, now: Date): AgentCheckpoint {
  const messages: ChatMessage[] = state.messages.map((message) =>
    message.role === 'tool'
      ? {
          role: 'tool',
          results: message.results.map((result) =>
            state.unkeptCalls.has(result.callId)
              ? // Its brief has the calendar's words too: neither is kept.
                {
                  callId: result.callId,
                  name: result.name,
                  output: CALENDAR_NOT_KEPT,
                  isError: result.isError,
                }
              : result,
          ),
        }
      : message,
  );
  return {
    state: {
      version: CHECKPOINT_VERSION,
      startedAt: state.startedAt.toISOString(),
      machine: state.machine,
      messages,
      ledger: state.ledger.entries(),
      trace: { ...state.trace, steps: state.trace.steps.map(stepJson) },
      spent: state.spent,
      goal: state.goal,
      progress: state.progress,
      repairs: state.repairs,
      clarifications: state.clarifications,
      pending: state.pending,
      fallback: state.fallback,
      checks: state.checks,
    },
    version: CHECKPOINT_VERSION,
    expiresAt: new Date(now.getTime() + CHECKPOINT_TTL_MS),
  };
}

export function fromCheckpoint(runId: string, state: unknown): RunState | null {
  const parsed = Saved.safeParse(state);
  if (!parsed.success) return null;
  const saved = parsed.data;
  return {
    runId,
    startedAt: saved.startedAt,
    machine: saved.machine,
    messages: saved.messages.map(restoreMessage),
    ledger: restoreLedger(saved.ledger),
    trace: { ...saved.trace, steps: saved.trace.steps satisfies TracedStep[] },
    spent: saved.spent,
    // Their outputs were never saved, so nothing is left to keep out.
    unkeptCalls: new Set(),
    goal: saved.goal,
    progress: saved.progress,
    repairs: saved.repairs,
    clarifications: saved.clarifications,
    pending: saved.pending,
    fallback: saved.fallback,
    checks: saved.checks,
    // Like the calendar's outputs, never saved.
    calendarReads: [],
  };
}

const stepJson = (step: TracedStep) => ({ ...step, startedAt: step.startedAt.toISOString() });

/** A saved message as the run holds it: a result saved without a brief has none. */
function restoreMessage(message: z.infer<typeof Message>): ChatMessage {
  if (message.role !== 'tool') return message;
  return {
    role: 'tool',
    results: message.results.map(({ brief, ...result }) =>
      brief === undefined ? result : { ...result, brief },
    ),
  };
}
