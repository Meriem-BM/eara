import { createAgent, defineReadTool, TOOLS } from '@eara/agent';
import type { AgentRequest, ChatModel, StepInput, ToolResult } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { type ScriptedStep, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// An answer is checked against what was asked: every part accounted for, every claim
// cited. What falls short goes back once; what still falls short goes out as partial.

const FACT = 'The launch moved to January 20.';

const issues = defineReadTool({
  name: 'issues',
  description: 'Open issues.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({ receipts: [{ type: 'live', id: 'issue-1', text: FACT }] }),
});

const ask: AgentRequest = {
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'api',
  channelRef: null,
  question: 'When is the launch, and who owns it?',
  allowNoReply: false,
};

const planned = [
  {
    name: 'plan',
    input: {
      goal: 'Launch date and owner',
      finish: 'answer',
      steps: [{ tool: 'issues', why: 'the launch' }],
      parts: [
        { id: 'date', text: 'the launch date' },
        { id: 'owner', text: 'who owns it' },
      ],
    },
  },
  { name: 'issues', input: {} },
];

const answer = (
  parts: { id: string; status: 'done' | 'blocked'; note?: string }[],
  ref = 'm1',
) => ({
  name: 'answer',
  input: {
    citations: [{ ref, quote: 'January 20', claim: 'The launch is January 20.' }],
    answer: 'The launch is January 20.',
    abstained: false,
    parts,
  },
});
const dateOnly = answer([{ id: 'date', status: 'done' }]);
const both = answer([
  { id: 'date', status: 'done' },
  { id: 'owner', status: 'blocked', note: 'not found' },
]);

function agentOver(h: ReadHarness, model: ChatModel) {
  return createAgent({
    model,
    reader: createMemoryReader(h.readDeps),
    log: agentLog,
    operations: agentOperations,
    clock: h.deps.clock,
    ids: h.deps.ids,
    tools: [issues, ...TOOLS],
  });
}

const lastResults = (input: StepInput | undefined): readonly ToolResult[] => {
  const last = input?.messages.at(-1);
  return last?.role === 'tool' ? last.results : [];
};

async function run(...steps: ScriptedStep[]) {
  const h = await readHarness();
  const chat = scriptedChat(...steps);
  const reply = await agentOver(h, chat.model).run(ask);
  return { reply, inputs: chat.inputs };
}

describe('the completion check', () => {
  it('an answer that leaves a part out goes back once, naming it, and the fixed one goes out', async () => {
    const { reply, inputs } = await run(planned, [dateOnly], [both]);
    expect(inputs).toHaveLength(3);
    const [sentBack] = lastResults(inputs[2]);
    expect(sentBack).toMatchObject({ isError: true });
    expect(sentBack?.output).toContain('incomplete');
    expect(sentBack?.output).toContain('who owns it');
    expect(reply).toMatchObject({ outcome: 'partial', answer: 'The launch is January 20.' });
  });

  it('still incomplete after the repair, the answer goes out as partial', async () => {
    const { reply, inputs } = await run(planned, [dateOnly], [dateOnly]);
    expect(inputs).toHaveLength(3);
    expect(reply).toMatchObject({ outcome: 'partial', abstained: false });
  });

  it('a repair answers every call the finishing step made', async () => {
    const { inputs } = await run(planned, [{ name: 'issues', input: {} }, dateOnly], [both]);
    const results = lastResults(inputs[2]);
    expect(results.map((result) => result.callId)).toEqual(['call-1-0', 'call-1-1']);
    expect(results[0]?.output).toContain('not_run');
    expect(results[1]?.output).toContain('incomplete');
  });

  it('an uncited claim goes back once to be cited or dropped', async () => {
    const lookup = [{ name: 'issues', input: {} }];
    const { reply, inputs } = await run(lookup, [answer([], 'm9')], [answer([])]);
    expect(inputs).toHaveLength(3);
    expect(lastResults(inputs[2])[0]?.output).toContain('The launch is January 20.');
    expect(reply).toMatchObject({ outcome: 'answered', answer: 'The launch is January 20.' });
  });

  it('every part done and cited goes out at once, answered', async () => {
    const done = answer([
      { id: 'date', status: 'done' },
      { id: 'owner', status: 'done' },
    ]);
    const { reply, inputs } = await run(planned, [done]);
    expect(inputs).toHaveLength(2);
    expect(reply.outcome).toBe('answered');
  });

  it('after two steps that find nothing new it is told to change approach, then may only finish', async () => {
    const nothing = defineReadTool({
      name: 'nothing',
      description: 'Finds nothing.',
      input: z.object({ query: z.string() }),
      surfaces: ['chat'],
      run: async () => ({ receipts: [] }),
    });
    const h = await readHarness();
    const chat = scriptedChat(
      [{ name: 'nothing', input: { query: 'launch' } }],
      [{ name: 'nothing', input: { query: 'launch date' } }],
      [{ name: 'nothing', input: { query: 'release' } }],
      [{ name: 'answer', input: { citations: [], answer: '', abstained: true } }],
    );
    const agent = createAgent({
      model: chat.model,
      reader: createMemoryReader(h.readDeps),
      log: agentLog,
      operations: agentOperations,
      clock: h.deps.clock,
      ids: h.deps.ids,
      tools: [nothing, ...TOOLS],
    });
    const reply = await agent.run(ask);

    const note = chat.inputs[2]?.messages.at(-1);
    expect(note?.role).toBe('user');
    const text = note?.role === 'user' ? note.content : '';
    expect(text).toContain('nothing {"query":"launch"}');
    expect(text).toContain('nothing {"query":"launch date"}');
    expect(chat.inputs[2]?.only).toBeUndefined();
    expect(chat.inputs[3]?.only).toContain('answer');
    expect(reply.outcome).toBe('insufficient_evidence');
  });

  it('a repair on the last step it may take keeps the first answer, sent out as partial', async () => {
    let page = 0;
    const fresh = defineReadTool({
      name: 'fresh',
      description: 'Something new each time.',
      input: z.object({ page: z.number() }),
      surfaces: ['chat'],
      run: async (_ctx, input) => ({
        receipts: [{ type: 'live', id: `fresh-${input.page}`, text: `${FACT} (${input.page})` }],
      }),
    });
    const h = await readHarness();
    // Something new at each of the first five steps; the sixth, the last, answers.
    const chat = scriptedChat(() => {
      page += 1;
      if (page === 1)
        return [planned[0] ?? { name: 'plan', input: {} }, { name: 'fresh', input: { page } }];
      return page < 6 ? [{ name: 'fresh', input: { page } }] : [dateOnly];
    });
    const agent = createAgent({
      model: chat.model,
      reader: createMemoryReader(h.readDeps),
      log: agentLog,
      operations: agentOperations,
      clock: h.deps.clock,
      ids: h.deps.ids,
      tools: [fresh, ...TOOLS],
    });
    const reply = await agent.run(ask);

    expect(chat.inputs).toHaveLength(6);
    expect(reply).toMatchObject({ outcome: 'partial', answer: 'The launch is January 20.' });
  });

  it('a repair right after a stall gets no second progress note', async () => {
    const nothing = defineReadTool({
      name: 'nothing',
      description: 'Finds nothing.',
      input: z.object({ query: z.string() }),
      surfaces: ['chat'],
      run: async () => ({ receipts: [] }),
    });
    const h = await readHarness();
    const chat = scriptedChat(
      [{ name: 'nothing', input: { query: 'launch' } }],
      [{ name: 'nothing', input: { query: 'launch date' } }],
      [answer([], 'm9')],
      [{ name: 'answer', input: { citations: [], answer: '', abstained: true } }],
    );
    const agent = createAgent({
      model: chat.model,
      reader: createMemoryReader(h.readDeps),
      log: agentLog,
      operations: agentOperations,
      clock: h.deps.clock,
      ids: h.deps.ids,
      tools: [nothing, ...TOOLS],
    });
    await agent.run(ask);

    const notes = (chat.inputs[3]?.messages ?? []).filter(
      (message) => message.role === 'user' && message.content.startsWith('<progress_note>'),
    );
    expect(notes).toHaveLength(1);
    expect(chat.inputs[3]?.messages.at(-1)?.role).toBe('tool');
  });
});
