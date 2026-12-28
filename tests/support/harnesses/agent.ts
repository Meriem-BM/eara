import { createAgent, defineReadTool, TOOLS } from '@eara/agent';
import type { AgentRequest, AgentRunTrace, ChatModel, StepInput, Telemetry } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { z } from 'zod';
import { withAdmin } from '../db.ts';
import { plan, type ScriptedStep, scriptedChat } from '../mocks/models.ts';
import type { ReadHarness } from './read.ts';
import { agentLog, agentOperations } from './workspace.ts';
import { people, scopeOf } from './write.ts';

// The agent on a scripted model, with real memory on Postgres and the real run log.

type AgentDeps = Parameters<typeof createAgent>[0];

/** An agent over this harness. `tools` are added to Eara's own. */
export const agentOn = (
  h: ReadHarness,
  model: ChatModel,
  { tools = [], ...parts }: Partial<AgentDeps> = {},
) =>
  createAgent({
    model,
    reader: createMemoryReader(h.readDeps),
    log: agentLog,
    operations: agentOperations,
    clock: h.deps.clock,
    ids: h.deps.ids,
    tools: [...tools, ...TOOLS],
    ...parts,
  });

/** An agent that takes these steps, with `look_up` and the tools given. */
export function agentWith(h: ReadHarness, tools: AgentDeps['tools'], ...steps: ScriptedStep[]) {
  const chat = scriptedChat(...steps);
  const reader = createMemoryReader(h.readDeps);
  const agent = agentOn(h, chat.model, { reader, tools: [lookUp, ...(tools ?? [])] });
  return { agent, reader, inputs: chat.inputs };
}

/** A plain search tool, so these tests don't depend on the real tools' details. */
export const lookUp = defineReadTool({
  name: 'look_up',
  description: 'Search memory.',
  input: z.object({ query: z.string().min(1) }),
  surfaces: ['chat'],
  run: async (ctx, input) => ({ receipts: await ctx.reader.search(ctx.scope, plan(input.query)) }),
});

/** Sara's question, asked over the API unless told otherwise. */
export const ask = (question: string, overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'api',
  channelRef: null,
  question,
  ...overrides,
});

/** Answers by quoting what a lookup returned. */
export const answering = (quoteFrom: string) => (input: StepInput) => [
  {
    name: 'answer',
    input: {
      citations: [{ ref: refFor(input, quoteFrom), quote: quoteFrom }],
      answer: 'January 20.',
      abstained: false,
    },
  },
];

/** The ref the model was shown for the item whose text contains `text`. */
function refFor(input: StepInput, text: string): string {
  for (const message of input.messages) {
    if (message.role !== 'tool') continue;
    for (const result of message.results) {
      const items = z
        .object({ items: z.array(z.object({ ref: z.string(), text: z.string() })) })
        .safeParse(JSON.parse(result.output));
      const item = items.success ? items.data.items.find((i) => i.text.includes(text)) : undefined;
      if (item !== undefined) return item.ref;
    }
  }
  throw new Error(`no item says "${text}"`);
}

/** The results the model was last shown (a progress note may follow them). */
export const lastToolResults = (input: StepInput | undefined) => {
  const last = input?.messages.findLast((message) => message.role === 'tool');
  return last?.role === 'tool' ? last.results : [];
};

/** Telemetry that keeps what it is handed. */
export function watched(): { telemetry: Pick<Telemetry, 'recordRun'>; runs: AgentRunTrace[] } {
  const runs: AgentRunTrace[] = [];
  return {
    telemetry: { recordRun: (run) => runs.push(run) },
    runs,
  };
}

/** A run as it was logged, and its steps in order. */
export async function loggedRun(runId: string) {
  return withAdmin(async (client) => {
    const run = await client.query('SELECT status, outcome, steps FROM agent_runs WHERE id = $1', [
      runId,
    ]);
    const steps = await client.query(
      "SELECT kind, tool, error_code FROM agent_steps WHERE run_id = $1 AND kind <> 'state' ORDER BY position",
      [runId],
    );
    return { run: run.rows[0], steps: steps.rows };
  });
}

/** A question already asked and answered in this chat. */
export async function answeredBefore(
  h: ReadHarness,
  scope: AgentRequest['scope'],
  {
    question,
    answer,
    channelRef,
    origin = 'telegram',
  }: { question: string; answer: string; channelRef: string; origin?: 'telegram' | 'email' },
) {
  const id = h.deps.ids.uuid();
  const now = h.deps.clock.now();
  await agentLog.startRun(scope, {
    id,
    surface: origin === 'email' ? 'email' : 'chat',
    origin,
    channelRef,
    question,
    model: 'agent@fake',
    createdAt: now,
    requestKey: null,
  });
  await agentLog.finishRun(scope, id, {
    status: 'completed',
    outcome: 'answered',
    answer,
    citations: [],
    steps: 1,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
    latencyMs: 0,
    finishedAt: now,
  });
}
