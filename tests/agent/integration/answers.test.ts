import { defineActionTool, defineReadTool } from '@eara/agent';
import { withAdmin } from '@support/db.ts';
import {
  agentOn,
  agentWith,
  answeredBefore,
  answering,
  ask,
  lastToolResults,
  loggedRun,
  watched,
} from '@support/harnesses/agent.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// What may go out as an answer, and what is dropped or sent back.

const MOVED = 'We moved the launch to January 20.';

/** One long transcript excerpt, longer than the model is shown of it. */
const EXCERPT = `Omar: we agreed the launch moves to January 20. ${'and then a long discussion '.repeat(200)}`;
const longRead = defineReadTool({
  name: 'long_read',
  description: 'Returns one long excerpt.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({ receipts: [{ type: 'live', id: 'excerpt-1', text: EXCERPT }] }),
});

describe('answers', () => {
  it('a quote from the shown part of a cut item still checks', async () => {
    const h = await readHarness();
    const quote = 'we agreed the launch moves to January 20.';
    const { agent, inputs } = agentWith(
      h,
      [longRead],
      [{ name: 'long_read', input: {} }],
      answering(quote),
    );
    const reply = await agent.run(ask('When do we launch?'));
    // A live item's quote supports the answer, but isn't shown as a source.
    expect(reply).toMatchObject({ answer: 'January 20.', abstained: false });
    const [shown] = lastToolResults(inputs[1]);
    expect(shown?.output.length).toBeLessThan(EXCERPT.length);
    expect(shown?.output).toContain('…');
  });

  it('drops a citation to something this run never returned, even from an earlier turn', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const scope = scopeOf(people.sara);
    await answeredBefore(h, scope, {
      question: 'When do we launch?',
      answer: MOVED,
      channelRef: 'chat-1',
    });
    const { agent, inputs } = agentWith(
      h,
      [],
      [
        {
          name: 'answer',
          input: {
            citations: [{ ref: 'm1', quote: MOVED }],
            answer: 'January 20.',
            abstained: false,
          },
        },
      ],
    );

    const reply = await agent.run(ask('And is that still the date?', { channelRef: 'chat-1' }));

    expect(reply).toMatchObject({ abstained: true, answer: "I don't have anything on that yet." });
    // The earlier turn was shown, as context only.
    const [first] = inputs[0]?.messages ?? [];
    expect(first?.role === 'user' && first.content).toContain(MOVED);
  });

  it('answers from what an action returned, quoted exactly', async () => {
    const h = await readHarness();
    const close = defineActionTool({
      name: 'close_issue',
      description: 'Closes an issue.',
      input: z.object({ number: z.number() }),
      change: z.object({ number: z.number() }),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: 'Close issue #12.', change }),
      run: async () => ({
        receipts: [{ type: 'live', id: 'issue#12', text: 'Closed issue #12: Launch countdown' }],
      }),
    });
    const chat = scriptedChat(
      [
        {
          name: 'plan',
          input: {
            goal: 'Close #12',
            finish: 'answer',
            steps: [{ tool: 'close_issue', why: 'asked' }],
          },
        },
      ],
      [{ name: 'close_issue', input: { number: 12 } }],
      [
        {
          name: 'answer',
          input: {
            citations: [{ ref: 'm1', quote: 'Closed issue #12' }],
            answer: 'Closed #12.',
            abstained: false,
          },
        },
      ],
    );
    const { telemetry, runs } = watched();
    const agent = agentOn(h, chat.model, {
      tools: [close],
      telemetry,
    });

    const reply = await agent.run(ask('Close issue 12'));

    expect(reply).toMatchObject({ answer: 'Closed #12.', abstained: false, citations: [] });
    expect((await loggedRun(reply.runId)).run.outcome).toBe('answered');
    expect(runs[0]?.steps).toContainEqual(
      expect.objectContaining({ tool: 'close_issue', receiptIds: [] }),
    );
  });

  it('answers from the calendar when the quote checks out, and never saves that answer', async () => {
    const h = await readHarness();
    const text = '2026-12-09, 10:00 to 10:30: Pricing review, with Omar Said.';
    const calendarTool = defineReadTool({
      name: 'calendar_day',
      description: 'A day.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => ({ receipts: [{ type: 'calendar', id: '2026-12-09#0', text }] }),
    });
    const answer = (quote: string) => [
      {
        name: 'answer',
        input: { citations: [{ ref: 'm1', quote }], answer: 'Pricing at 10:00.', abstained: false },
      },
    ];
    const calendarWatch = watched();
    const chat = scriptedChat(
      [{ name: 'calendar_day', input: {} }],
      // Refused, since it has read something. Its words come from the calendar all the same.
      [{ name: 'reply', input: { text: 'You have the Pricing review.' } }],
      answer('10:00 to 10:30: Pricing review'),
      [{ name: 'calendar_day', input: {} }],
      answer('11:00: Budget review'),
    );
    const agent = agentOn(h, chat.model, {
      tools: [calendarTool],
      telemetry: calendarWatch.telemetry,
    });

    const reply = await agent.run(ask("What's on tomorrow?"));
    expect(reply).toMatchObject({ answer: 'Pricing at 10:00.', abstained: false, citations: [] });
    const saved = await withAdmin((client) =>
      client.query('SELECT status, outcome, answer FROM agent_runs WHERE id = $1', [reply.runId]),
    );
    expect(saved.rows).toEqual([{ status: 'completed', outcome: 'answered', answer: null }]);
    const steps = await withAdmin((client) =>
      client.query('SELECT * FROM agent_steps WHERE run_id = $1', [reply.runId]),
    );
    expect(JSON.stringify(steps.rows)).not.toContain('Pricing');
    expect(JSON.stringify(calendarWatch.runs[0]?.steps)).not.toContain('Pricing');
    // Nor is it sent anywhere: neither the answer nor what the calendar said.
    expect(calendarWatch.runs[0]).toMatchObject({ answer: null });
    expect(calendarWatch.runs[0]?.steps).toContainEqual(
      expect.objectContaining({ tool: 'calendar_day', output: null }),
    );
    // Nothing on the calendar says that.
    expect(await agent.run(ask('Anything else?'))).toMatchObject({ abstained: true });
  });

  it('replies in its own words to what is not about the team, with nothing to check', async () => {
    const h = await readHarness();
    const { agent } = agentWith(
      h,
      [],
      [{ name: 'reply', input: { text: 'Hi Sara! What can I do?' } }],
    );

    const reply = await agent.run(ask('hello'));

    expect(reply).toMatchObject({
      answer: 'Hi Sara! What can I do?',
      abstained: false,
      citations: [],
    });
    expect((await loggedRun(reply.runId)).run.outcome).toBe('answered');
  });

  it('once it has read memory, only a cited answer may finish', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { agent, inputs } = agentWith(
      h,
      [],
      [{ name: 'look_up', input: { query: 'launch' } }],
      [{ name: 'reply', input: { text: 'We launch on May 1.' } }],
      answering(MOVED),
    );

    const reply = await agent.run(ask('When do we launch?'));

    expect(reply).toMatchObject({ answer: 'January 20.', abstained: false });
    expect(lastToolResults(inputs[2])).toMatchObject([{ name: 'reply', isError: true }]);
    const { steps } = await loggedRun(reply.runId);
    expect(steps).toContainEqual({ kind: 'tool', tool: 'reply', error_code: 'not_offered' });
  });

  it('introduces itself in fixed words from its profile, whatever the model adds', async () => {
    const h = await readHarness();
    const { agent } = agentWith(
      h,
      [],
      [{ name: 'introduce', input: { answer: 'We launch on May 1.' } }],
    );

    const reply = await agent.run(
      ask('Who are you?', {
        assistant: {
          name: 'Nova',
          role: 'Executive Assistant',
          company: 'Fernway',
          reportsTo: null,
          languages: ['en'],
          personality: '',
        },
      }),
    );

    expect(reply).toMatchObject({ abstained: false, citations: [] });
    expect(reply.answer).toContain("I'm Nova, an AI working as Executive Assistant for Fernway.");
    expect(reply.answer).not.toContain('May 1');
  });
});
