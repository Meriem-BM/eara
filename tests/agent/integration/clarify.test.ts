import { LIMITS } from '@agent/constants/limits.ts';
import { defineReadTool } from '@eara/agent';
import type { AgentRequest, ChatModel, StepInput } from '@eara/core';
import { EaraError } from '@eara/core';
import { withAdmin } from '@support/db.ts';
import { agentOn } from '@support/harnesses/agent.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// A request that could mean two things: one question back, and the asker's answer.

const QUESTION = 'The Paylane launch or the Fernway one?';

const ask = (overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'telegram:chat-1',
  question: 'When is the launch?',
  ...overrides,
});

const launches = defineReadTool({
  name: 'launches',
  description: 'Launches.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({
    receipts: [
      { type: 'live', id: 'paylane', text: 'The Paylane launch is on January 20.' },
      { type: 'live', id: 'fernway', text: 'The Fernway launch is on March 2.' },
    ],
  }),
});

const lookUp = [{ name: 'launches', input: {} }];
const paylane = [
  {
    name: 'answer',
    input: {
      citations: [{ ref: 'm1', quote: 'January 20' }],
      answer: 'January 20.',
      abstained: false,
    },
  },
];
const abstain = [{ name: 'answer', input: { citations: [], answer: '', abstained: true } }];

const lastTool = (input: StepInput | undefined) =>
  input?.messages.findLast((m) => m.role === 'tool');
const userTexts = (input: StepInput | undefined) =>
  (input?.messages ?? []).flatMap((m) => (m.role === 'user' ? [m.content] : []));
const clarify = [{ name: 'clarify', input: { question: QUESTION } }];

function agentOver(h: ReadHarness, model: ChatModel, tools = [launches]) {
  return agentOn(h, model, {
    tools: [...tools],
  });
}

const runRow = (id: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query(
      'SELECT status, outcome, state FROM agent_runs WHERE id = $1',
      [id],
    );
    return rows[0];
  });

describe('asking what they mean', () => {
  it('an ambiguous request ends with the question, the run waiting for the answer', async () => {
    const h = await readHarness();
    const reply = await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    expect(reply).toMatchObject({ answer: QUESTION, outcome: 'needs_clarification' });
    expect(await runRow(reply.runId)).toMatchObject({
      status: 'waiting_for_input',
      outcome: 'needs_clarification',
      state: expect.anything(),
    });
  });

  it('the next message answers the question, and the run goes on to answer', async () => {
    const h = await readHarness();
    const asked = await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    const then = scriptedChat(paylane);
    const reply = await agentOver(h, then.model).run(ask({ question: 'The Paylane one' }));
    expect(reply).toMatchObject({ runId: asked.runId, outcome: 'answered', answer: 'January 20.' });
    expect(userTexts(then.inputs[0]).at(-1)).toBe(
      '<reply_from_asker>\n"The Paylane one"\n</reply_from_asker>',
    );
    expect(await runRow(asked.runId)).toMatchObject({ status: 'completed', state: null });
  });

  it("only the asker's next message answers the question", async () => {
    const h = await readHarness();
    const asked = await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    const linas = await agentOver(h, scriptedChat(lookUp, abstain).model).run(
      ask({ scope: scopeOf(people.lina), question: 'The Paylane one' }),
    );
    expect(linas.runId).not.toBe(asked.runId);
    expect(await runRow(asked.runId)).toMatchObject({ status: 'waiting_for_input' });
  });

  it('a run asks at most once', async () => {
    const h = await readHarness();
    await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    const then = scriptedChat(clarify, abstain);
    const reply = await agentOver(h, then.model).run(ask({ question: 'Which do you mean?' }));
    expect(reply.outcome).toBe('insufficient_evidence');
    const refused = lastTool(then.inputs[1]);
    expect(refused?.role === 'tool' && refused.results[0]?.output).toContain('asked already');
  });

  it('the reply answers every call the asking step made', async () => {
    const h = await readHarness();
    await agentOver(h, scriptedChat(lookUp, [...lookUp, ...clarify]).model).run(ask());
    const then = scriptedChat(paylane);
    await agentOver(h, then.model).run(ask({ question: 'The Paylane one' }));
    const results = lastTool(then.inputs[0]);
    expect(results?.role === 'tool' && results.results.map((r) => r.name)).toEqual([
      'launches',
      'clarify',
    ]);
  });

  it('a run waiting after an escalation still needs "try again"', async () => {
    const h = await readHarness();
    const chat = scriptedChat(lookUp);
    const down: ChatModel = {
      version: chat.model.version,
      step: async (input) => {
        if (chat.inputs.length >= 1) throw new EaraError('unavailable', 'Unavailable');
        return chat.model.step(input);
      },
    };
    const stopped = await agentOver(h, down).run(ask());
    expect(stopped.outcome).toBe('escalated');
    const other = await agentOver(h, scriptedChat(lookUp, abstain).model).run(
      ask({ question: 'Who owns the budget?' }),
    );
    expect(other.runId).not.toBe(stopped.runId);
    expect(await runRow(stopped.runId)).toMatchObject({ status: 'waiting_for_input' });
  });

  it('with nothing saved, the answer is read beside the question it answers', async () => {
    const h = await readHarness();
    const day = defineReadTool({
      name: 'calendar_day',
      description: 'A day.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => ({
        receipts: [{ type: 'calendar', id: '2026-12-09#0', text: 'Board review at 10.' }],
      }),
    });
    const asked = await agentOver(
      h,
      scriptedChat([{ name: 'calendar_day', input: {} }], clarify).model,
      [day],
    ).run(ask());
    expect((await runRow(asked.runId))?.state).toBeNull();

    const then = scriptedChat(abstain);
    const reply = await agentOver(h, then.model, [day]).run(ask({ question: 'Tomorrow' }));
    expect(reply.runId).not.toBe(asked.runId);
    const texts = userTexts(then.inputs[0]);
    expect(texts[0]).toContain('When is the launch?');
    expect(texts.at(-1)).toBe('<reply_from_asker>\n"Tomorrow"\n</reply_from_asker>');
  });

  it('with nothing saved, the new run may not ask again', async () => {
    const h = await readHarness();
    const day = defineReadTool({
      name: 'calendar_day',
      description: 'A day.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => ({
        receipts: [{ type: 'calendar', id: '2026-12-09#0', text: 'Board review at 10.' }],
      }),
    });
    const readDay = [{ name: 'calendar_day', input: {} }];
    await agentOver(h, scriptedChat(readDay, clarify).model, [day]).run(ask());
    const then = scriptedChat(readDay, clarify, abstain);
    const reply = await agentOver(h, then.model, [day]).run(ask({ question: 'Tomorrow' }));
    expect(reply.outcome).toBe('insufficient_evidence');
  });

  it('the same question sent again is not taken as its own answer', async () => {
    const h = await readHarness();
    const asked = await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    const retried = await agentOver(h, scriptedChat(lookUp, clarify).model).run(ask());
    expect(retried).toMatchObject({ answer: QUESTION, outcome: 'needs_clarification' });
    expect(retried.runId).not.toBe(asked.runId);
  });

  it('an answer sent again gets the same reply, and is never read as a question', async () => {
    const h = await readHarness();
    const chat = scriptedChat(lookUp, clarify, paylane);
    const agent = agentOver(h, chat.model);
    await agent.run(ask({ requestKey: 'k-question' }));
    const reply = ask({ question: 'The Paylane one', requestKey: 'k-answer' });
    const first = await agent.run(reply);
    expect(await agent.run(reply)).toMatchObject({ runId: first.runId, answer: 'January 20.' });
    expect(chat.inputs).toHaveLength(3);
  });

  it('a question asked near the end of the budget still leaves a step to answer', async () => {
    const h = await readHarness();
    let found = 0;
    // Something new at every step, so the run never stalls.
    const news = defineReadTool({
      name: 'news',
      description: 'The latest.',
      input: z.object({ page: z.number() }),
      surfaces: ['chat'],
      run: async () => {
        found += 1;
        return { receipts: [{ type: 'live', id: `news-${found}`, text: `Item ${found}.` }] };
      },
    });
    const pages = Array.from({ length: LIMITS.chat.maxSteps - 2 }, (_, page) => [
      { name: 'news', input: { page } },
    ]);
    const chat = scriptedChat(...pages, clarify, abstain);
    const agent = agentOver(h, chat.model, [news]);
    await agent.run(ask());
    await agent.run(ask({ question: 'The Paylane one' }));
    expect(chat.inputs).toHaveLength(LIMITS.chat.maxSteps);
    expect(chat.inputs.at(-1)?.only).toContain('answer');
  });
});
