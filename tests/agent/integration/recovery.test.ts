import { en } from '@agent/wording/en.ts';
import { type createAgent, defineActionTool, defineReadTool } from '@eara/agent';
import type {
  AgentRequest,
  ChatModel,
  ConfirmationReader,
  StepInput,
  ToolResult,
} from '@eara/core';
import { EaraError } from '@eara/core';
import { withAdmin } from '@support/db.ts';
import { agentOn } from '@support/harnesses/agent.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { fakeConfirmationReader, type ScriptedStep, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// A failure handled for its kind: a passing outage retried, the rest told to the model.

const FACT = 'The launch moved to January 20.';

const ask = (overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'api',
  channelRef: null,
  question: 'When is the launch?',
  ...overrides,
});

const cited = [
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

/** A read that fails as unavailable its first `failures` times. */
function flakyRead(failures: number) {
  let calls = 0;
  const tool = defineReadTool({
    name: 'issues',
    description: 'Open issues.',
    input: z.object({}),
    surfaces: ['chat'],
    run: async () => {
      calls += 1;
      if (calls <= failures) throw new EaraError('unavailable', 'Issues are unavailable');
      return { receipts: [{ type: 'live', id: 'issue-1', text: FACT }] };
    },
  });
  return { tool, calls: () => calls };
}

function agentOver(
  h: ReadHarness,
  model: ChatModel,
  tools: Parameters<typeof createAgent>[0]['tools'],
  retryDelayMs = 0,
  replies?: ConfirmationReader,
) {
  return agentOn(h, model, {
    ...(replies ? { replies } : {}),
    tools: tools ?? [],
    retryDelayMs,
  });
}

const resultsIn = (input: StepInput | undefined): readonly ToolResult[] => {
  const last = input?.messages.findLast((message) => message.role === 'tool');
  return last?.role === 'tool' ? last.results : [];
};

async function run(
  tools: Parameters<typeof agentOver>[2],
  retryDelayMs: number,
  ...steps: ScriptedStep[]
) {
  const h = await readHarness();
  const chat = scriptedChat(...steps);
  const reply = await agentOver(h, chat.model, tools, retryDelayMs).run(ask());
  return { reply, inputs: chat.inputs };
}

describe('recovering from a failure', () => {
  it('a read that is briefly unavailable is retried and its result used', async () => {
    const issues = flakyRead(1);
    const { reply } = await run([issues.tool], 0, [{ name: 'issues', input: {} }], cited);
    expect(issues.calls()).toBe(2);
    expect(reply).toMatchObject({ outcome: 'answered', answer: 'January 20.' });
  });

  it('a read still unavailable after its retries goes back once, and is not called again', async () => {
    const issues = flakyRead(99);
    const lookup = [{ name: 'issues', input: {} }];
    const { inputs } = await run([issues.tool], 0, lookup, lookup, abstain);
    expect(issues.calls()).toBe(3);
    expect(resultsIn(inputs[1])[0]?.output).toContain("Don't call it again");
  });

  it('says it could not look, when nothing was found because something is down', async () => {
    const lookup = [{ name: 'issues', input: {} }];
    const { reply } = await run([flakyRead(99).tool], 0, lookup, abstain);
    expect(reply).toMatchObject({ abstained: true, answer: en.reply.couldNotLook });

    // It answered in the end, so finding nothing is the truth.
    const { reply: found } = await run([flakyRead(1).tool], 0, lookup, abstain);
    expect(found.answer).toBe(en.reply.nothingYet);
  });

  it('tells the model when it is on its last step, and the asker when time ran out', async () => {
    const looks = Array.from({ length: 6 }, (_, step) => [
      { name: 'search_memory', input: { query: `launch ${step}` } },
    ]);
    const { reply, inputs } = await run([], 0, ...looks);
    expect(JSON.stringify(inputs.at(-1)?.messages)).toContain('last step');
    expect(JSON.stringify(inputs[0]?.messages)).not.toContain('last step');
    expect(reply).toMatchObject({ outcome: 'budget_exhausted', answer: en.reply.ranOut });
  });

  it('an action that fails runs once, even when the model calls it again', async () => {
    let calls = 0;
    const close = defineActionTool({
      name: 'close_issue',
      description: 'Closes one.',
      input: z.object({}),
      change: z.object({}),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: 'Close the issue.', change }),
      run: async () => {
        calls += 1;
        throw new EaraError('unavailable', 'Issues are unavailable');
      },
    });
    const plan = {
      goal: 'Close it',
      finish: 'reply',
      steps: [{ tool: 'close_issue', why: 'asked' }],
    };
    const { inputs, reply } = await run(
      [close],
      0,
      [{ name: 'plan', input: plan }],
      [{ name: 'close_issue', input: {} }],
      [{ name: 'close_issue', input: {} }],
      [{ name: 'reply', input: { text: 'It may not have gone through.' } }],
    );
    expect(calls).toBe(1);
    expect(resultsIn(inputs[2])[0]?.output).toContain('may or may not have happened');
    expect(reply.answer).toContain('(That may or may not have gone through');

    const { reply: silent } = await run(
      [close],
      0,
      [{ name: 'plan', input: plan }],
      [{ name: 'close_issue', input: {} }],
      abstain,
    );
    expect(silent.answer).toBe(en.approval.unsure);
  });

  it('a change that breaks stops only itself: another one with the same tool still runs', async () => {
    const tried: number[] = [];
    const close = defineActionTool({
      name: 'close_issue',
      description: 'Closes one.',
      input: z.object({ number: z.number() }),
      change: z.object({ number: z.number() }),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: `Close ${change.number}.`, change }),
      run: async (_ctx, { number }) => {
        tried.push(number);
        if (number === 23) throw new EaraError('unavailable', 'Issues are unavailable');
        return { receipts: [{ type: 'live', id: `issue-${number}`, text: `Closed ${number}.` }] };
      },
    });
    const plan = {
      goal: 'Close both',
      finish: 'reply',
      steps: [{ tool: 'close_issue', why: 'asked' }],
    };
    const closing = (number: number) => [{ name: 'close_issue', input: { number } }];
    const { inputs } = await run(
      [close],
      0,
      [{ name: 'plan', input: plan }],
      closing(23),
      closing(24),
      closing(23),
      [{ name: 'reply', input: { text: 'Closed 24.' } }],
    );
    expect(tried).toEqual([23, 24]);
    expect(resultsIn(inputs[3])[0]?.output).toContain('Closed 24.');
    expect(resultsIn(inputs[4])[0]?.output).toContain('may or may not have happened');
  });

  it('a retry never sleeps past the time left', async () => {
    const issues = flakyRead(1);
    const { reply } = await run([issues.tool], 60_000, [{ name: 'issues', input: {} }], abstain);
    expect(issues.calls()).toBe(1);
    expect(reply.outcome).toBe('insufficient_evidence');
  });

  it('a permanent failure tells the model to mark the part blocked', async () => {
    const locked = defineReadTool({
      name: 'locked',
      description: 'Out of reach.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => {
        throw new EaraError('forbidden', 'That is not yours to see.');
      },
    });
    const { inputs } = await run([locked], 0, [{ name: 'locked', input: {} }], abstain);
    expect(resultsIn(inputs[1])[0]?.output).toContain('mark the part it was for as blocked');
  });

  describe('escalation', () => {
    /** A scripted model that is unavailable from its `downAt`-th call on. */
    function goesDown(downAt: number, ...steps: ScriptedStep[]) {
      const chat = scriptedChat(...steps);
      let calls = 0;
      const model: ChatModel = {
        version: chat.model.version,
        step: async (input) => {
          calls += 1;
          if (calls >= downAt)
            throw new EaraError('unavailable', 'The model provider is unavailable');
          return chat.model.step(input);
        },
      };
      return { model, inputs: chat.inputs };
    }
    const runRow = (id: string) =>
      withAdmin(async (client) => {
        const { rows } = await client.query(
          'SELECT status, outcome, state FROM agent_runs WHERE id = $1',
          [id],
        );
        return rows[0];
      });

    it('a model that stays unavailable ends the chat run escalated, its state kept', async () => {
      const h = await readHarness();
      const issues = flakyRead(0);
      const down = goesDown(2, [{ name: 'issues', input: {} }]);
      const reply = await agentOver(h, down.model, [issues.tool]).run(
        ask({ channelRef: 'telegram:chat-0' }),
      );
      expect(reply.outcome).toBe('escalated');
      expect(reply.answer).toContain('try again');
      expect(reply.answer).toContain('I had found 1 thing so far.');
      expect(await runRow(reply.runId)).toMatchObject({
        status: 'waiting_for_input',
        outcome: 'escalated',
        state: expect.anything(),
      });
    });

    it('on email the same failure fails the run, for its job to retry', async () => {
      const h = await readHarness();
      const down = goesDown(1);
      await expect(
        agentOver(h, down.model, []).run(ask({ surface: 'email', requestKey: 'email:k1' })),
      ).rejects.toMatchObject({ code: 'unavailable' });
    });

    it('a kept answer goes out instead of an escalation', async () => {
      const h = await readHarness();
      const issues = flakyRead(0);
      const halfCited = {
        name: 'answer',
        input: {
          citations: [
            { ref: 'm1', quote: 'January 20', claim: 'The launch is January 20.' },
            { ref: 'm9', quote: 'Omar', claim: 'Omar owns it.' },
          ],
          answer: 'January 20, and Omar owns it.',
          abstained: false,
        },
      };
      const down = goesDown(3, [{ name: 'issues', input: {} }], [halfCited]);
      const reply = await agentOver(h, down.model, [issues.tool]).run(
        ask({ channelRef: 'telegram:chat-5' }),
      );
      expect(reply).toMatchObject({ outcome: 'partial', answer: 'January 20, and Omar owns it.' });
    });

    it('greets the asker in an email, and not in a chat', async () => {
      const h = await readHarness();
      const reply = (surface: 'email' | 'chat') => {
        const { model } = scriptedChat([{ name: 'reply', input: { text: 'Glad it helped.' } }]);
        return agentOver(h, model, []).run(ask({ surface }));
      };
      expect((await reply('email')).answer).toMatch(/^Hi \w+,\n\nGlad it helped\.$/);
      expect((await reply('chat')).answer).toBe('Glad it helped.');
    });

    it('"try again" in the same conversation resumes the escalated run where it stopped', async () => {
      const h = await readHarness();
      const issues = flakyRead(0);
      let down = true;
      const chat = scriptedChat([{ name: 'issues', input: {} }], cited);
      const model: ChatModel = {
        version: chat.model.version,
        step: async (input) => {
          // The first step goes through. The next fails until the provider is back.
          if (chat.inputs.length === 1 && down) {
            throw new EaraError('unavailable', 'The model provider is unavailable');
          }
          return chat.model.step(input);
        },
      };
      const agent = agentOver(h, model, [issues.tool]);
      const inChat = { channelRef: 'telegram:chat-1' };
      const stopped = await agent.run(ask(inChat));
      expect(stopped.outcome).toBe('escalated');

      down = false;
      const reply = await agent.run(ask({ ...inChat, question: 'try again' }));
      expect(reply).toMatchObject({
        runId: stopped.runId,
        outcome: 'answered',
        answer: 'January 20.',
      });
      expect(issues.calls()).toBe(1);
      expect(await runRow(stopped.runId)).toMatchObject({ status: 'completed', state: null });
    });

    it('"try again" in another language, read by the reply reader, resumes the run', async () => {
      const h = await readHarness();
      const issues = flakyRead(0);
      let down = true;
      const chat = scriptedChat([{ name: 'issues', input: {} }], cited);
      const model: ChatModel = {
        version: chat.model.version,
        step: async (input) => {
          if (chat.inputs.length === 1 && down) {
            throw new EaraError('unavailable', 'The model provider is unavailable');
          }
          return chat.model.step(input);
        },
      };
      const replies = fakeConfirmationReader('try_again');
      const agent = agentOver(h, model, [issues.tool], 0, replies.reader);
      const inChat = { channelRef: 'telegram:chat-reessaie' };
      const stopped = await agent.run(ask(inChat));
      down = false;
      const reply = await agent.run(ask({ ...inChat, question: 'réessaie stp' }));
      expect(reply).toMatchObject({ runId: stopped.runId, outcome: 'answered' });
      expect(replies.heard).toEqual([{ reply: 'réessaie stp', expecting: 'go_on' }]);
    });

    it('only the asker\'s "try again" resumes their run', async () => {
      const h = await readHarness();
      const down = goesDown(2, [{ name: 'issues', input: {} }]);
      const agent = agentOver(h, down.model, [flakyRead(0).tool]);
      const inChat = { channelRef: 'telegram:chat-2' };
      const stopped = await agent.run(ask(inChat));

      const others = await agentOver(h, scriptedChat(abstain).model, []).run(
        ask({ ...inChat, scope: scopeOf(people.lina), question: 'try again' }),
      );
      expect(others.runId).not.toBe(stopped.runId);
      expect(await runRow(stopped.runId)).toMatchObject({ status: 'waiting_for_input' });
    });

    it('with nothing saved, "try again" asks the original question again', async () => {
      const h = await readHarness();
      const calendarDay = defineReadTool({
        name: 'calendar_day',
        description: 'A day.',
        input: z.object({}),
        surfaces: ['chat'],
        run: async () => ({
          receipts: [{ type: 'calendar', id: '2026-12-09#0', text: 'Board review at 10.' }],
        }),
      });
      const down = goesDown(2, [{ name: 'calendar_day', input: {} }]);
      const inChat = { channelRef: 'telegram:chat-3' };
      const stopped = await agentOver(h, down.model, [calendarDay]).run(ask(inChat));
      expect(stopped.outcome).toBe('escalated');
      expect((await runRow(stopped.runId))?.state).toBeNull();

      const again = scriptedChat(abstain);
      await agentOver(h, again.model, []).run(ask({ ...inChat, question: 'try again' }));
      const first = again.inputs[0]?.messages[0];
      const text = first?.role === 'user' ? first.content : '';
      expect(text).toContain('When is the launch?');
      expect(text).not.toContain('try again');
    });

    it('without a conversation to say "try again" in, the run fails as before', async () => {
      const h = await readHarness();
      const down = goesDown(1);
      await expect(agentOver(h, down.model, []).run(ask())).rejects.toMatchObject({
        code: 'unavailable',
      });
    });

    it('"try again" after the asker moved on starts afresh, not the old run', async () => {
      const h = await readHarness();
      const down = goesDown(2, [{ name: 'issues', input: {} }]);
      const inChat = { channelRef: 'telegram:chat-4' };
      const stopped = await agentOver(h, down.model, [flakyRead(0).tool]).run(ask(inChat));
      expect(stopped.outcome).toBe('escalated');
      const later = agentOver(h, scriptedChat(abstain).model, []);
      await later.run(ask({ ...inChat, question: 'Who owns the budget?' }));

      const again = await later.run(ask({ ...inChat, question: 'try again' }));
      expect(again.runId).not.toBe(stopped.runId);
      expect(await runRow(stopped.runId)).toMatchObject({ status: 'waiting_for_input' });
    });
  });
});
