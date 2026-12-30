import { UNNAMED_ASSISTANT } from '@agent/loop/setup/context.ts';
import { AskerError } from '@agent/tools/definition.ts';
import { en } from '@agent/wording/en.ts';
import { fr } from '@agent/wording/fr.ts';
import { type createAgent, defineActionTool, defineReadTool } from '@eara/agent';
import type { AgentRequest, ChatModel, ConfirmationReader, StepInput } from '@eara/core';
import { EaraError } from '@eara/core';
import { withAdmin } from '@support/db.ts';
import { agentOn } from '@support/harnesses/agent.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { fakeConfirmationReader, scriptedChat } from '@support/mocks/models.ts';
import type { FixedClock } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// Changing something outside Eara: through the gate, asked first when it must be, once.

const DESCRIPTION = 'Book "Pricing review" on Tue 13 Jan, 15:00–15:30 (Europe/Paris).';

const ask = (overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'telegram:chat-actions',
  question: 'Book the pricing review',
  ...overrides,
});

interface ActionOptions {
  approval?: 'ask' | 'none';
  refuse?: string;
  /** What making the change throws. */
  fails?: EaraError;
  /** What checking it first throws. */
  checkFails?: EaraError;
}

const DOWN = new EaraError('unavailable', 'The calendar is unavailable');

/** An action that counts its runs. It asks first unless told not to. */
function action(options: ActionOptions = {}) {
  let runs = 0;
  const tool = defineActionTool({
    name: 'make_booking',
    description: 'Books it.',
    input: z.object({ title: z.string() }),
    change: z.object({ title: z.string() }),
    surfaces: ['chat'],
    approval: options.approval ?? 'ask',
    prepare: async (_, change) => {
      if (options.checkFails !== undefined) throw options.checkFails;
      return options.refuse === undefined
        ? { description: DESCRIPTION, change }
        : { refusal: options.refuse };
    },
    run: async () => {
      runs += 1;
      if (options.fails !== undefined) throw options.fails;
      return { receipts: [{ type: 'live', id: 'event-1', text: 'Booked "Pricing review".' }] };
    },
  });
  return { tool, runs: () => runs };
}

const planned = {
  name: 'plan',
  input: { goal: 'Book it', finish: 'answer', steps: [{ tool: 'make_booking', why: 'asked' }] },
};
const book = { name: 'make_booking', input: { title: 'Pricing review' } };
const reply = (text: string) => [{ name: 'reply', input: { text } }];
const booked = [
  {
    name: 'answer',
    input: { citations: [{ ref: 'm1', quote: 'Booked' }], answer: 'Booked.', abstained: false },
  },
];
const abstain = [{ name: 'answer', input: { citations: [], answer: '', abstained: true } }];
const lastResults = (input: StepInput | undefined) => {
  const last = input?.messages.findLast((m) => m.role === 'tool');
  return last?.role === 'tool' ? last.results : [];
};
const lastUser = (input: StepInput | undefined) =>
  input?.messages.findLast((m) => m.role === 'user');

function agentOver(
  h: ReadHarness,
  model: ChatModel,
  tools: Parameters<typeof createAgent>[0]['tools'],
  operations = agentOperations,
  replies?: ConfirmationReader,
) {
  return agentOn(h, model, {
    ...(replies ? { replies } : {}),
    operations,
    tools: tools ?? [],
  });
}

/** Once a run read a calendar, nothing of it is saved, so a yes is settled without it. */
const calendarDay = defineReadTool({
  name: 'calendar_day',
  description: 'A day.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({
    receipts: [{ type: 'calendar', id: '2026-12-09#0', text: 'Free at 15:00.' }],
  }),
});

const operationsOf = (runId: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query(
      'SELECT status, input, description FROM agent_operations WHERE run_id = $1',
      [runId],
    );
    return rows;
  });
const operationIdOf = (runId: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query('SELECT id FROM agent_operations WHERE run_id = $1', [
      runId,
    ]);
    return String(rows[0]?.id);
  });
const runRow = (id: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query('SELECT status, outcome FROM agent_runs WHERE id = $1', [
      id,
    ]);
    return rows[0];
  });

describe('actions', () => {
  it('an action that asks first ends with what will happen, its operation proposed', async () => {
    const h = await readHarness();
    const booking = action();
    const out = await agentOver(h, scriptedChat([planned], [book]).model, [booking.tool]).run(
      ask(),
    );
    expect(out).toMatchObject({
      outcome: 'needs_approval',
      answer: `${DESCRIPTION}\n\nShall I go ahead?`,
    });
    expect(booking.runs()).toBe(0);
    expect(await runRow(out.runId)).toMatchObject({ status: 'waiting_for_approval' });
    expect(await operationsOf(out.runId)).toEqual([
      { status: 'proposed', input: { title: 'Pricing review' }, description: DESCRIPTION },
    ]);
  });

  it('an action that needs no approval runs once, recorded as applied', async () => {
    const h = await readHarness();
    const booking = action({ approval: 'none' });
    const chat = scriptedChat([planned], [book], reply('Booked.'));
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask());
    expect(booking.runs()).toBe(1);
    expect(await operationsOf(out.runId)).toMatchObject([{ status: 'applied' }]);
  });

  // Eara does noted work by itself, so what may not be done at once then may not after a reply either.
  it.each([
    ['its state is saved', []],
    ['nothing of it could be saved', [{ name: 'calendar_day', input: {} }]],
  ])('work that asks first still does after a reply, when %s', async (_what, read) => {
    const h = await readHarness();
    const booking = action({ approval: 'none' });
    const tools = [booking.tool, calendarDay];
    const clarify = [{ name: 'clarify', input: { question: 'Which day?' } }];
    const first = scriptedChat([planned, ...read], [book], clarify);
    const asked = await agentOver(h, first.model, tools).run(ask({ asksFirst: true }));
    expect(asked.outcome).toBe('needs_clarification');

    const then = scriptedChat([planned], [book], reply('Not without asking you.'));
    await agentOver(h, then.model, tools).run(ask({ question: 'Make it Friday' }));
    expect(then.inputs[0]?.tools.map(({ name }) => name)).not.toContain('make_booking');
    expect(booking.runs()).toBe(0);
  });

  it("an action its tool won't allow is told why, and nothing is proposed", async () => {
    const h = await readHarness();
    const booking = action({ refuse: 'Connect your Google Calendar first.' });
    const chat = scriptedChat([planned], [book], reply('You need to connect it.'));
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask());
    const results = chat.inputs[2]?.messages.findLast((m) => m.role === 'tool');
    expect(results?.role === 'tool' && results.results[0]?.output).toContain(
      'Connect your Google Calendar first.',
    );
    expect(await operationsOf(out.runId)).toEqual([]);
  });

  it('a booking the model only claims is said not to be made', async () => {
    const h = await readHarness();
    const booking = action();
    const chat = scriptedChat([planned], reply("C'est réservé !"));
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask());
    expect(out.answer).toBe("C'est réservé !\n\n(Nothing has been booked or changed.)");
    expect(booking.runs()).toBe(0);
  });

  it('says so in French when the company works in French', async () => {
    const h = await readHarness();
    const chat = scriptedChat([planned], reply("C'est réservé !"));
    const out = await agentOver(h, chat.model, [action().tool]).run(
      ask({ assistant: { ...UNNAMED_ASSISTANT, languages: ['fr', 'en'] } }),
    );
    expect(out.answer).toBe("C'est réservé !\n\n(Rien n'a été réservé ni modifié.)");
  });

  it('one change a step: a second action in the step is not done', async () => {
    const h = await readHarness();
    const booking = action();
    const out = await agentOver(h, scriptedChat([planned], [book, book]).model, [booking.tool]).run(
      ask(),
    );
    expect(out.outcome).toBe('needs_approval');
    expect(await operationsOf(out.runId)).toHaveLength(1);
  });

  it('a yes is for exactly what was shown, whoever goes by that name since', async () => {
    const h = await readHarness();
    let omar = 'omar@acme.test';
    const removed: string[] = [];
    const tool = defineActionTool({
      name: 'make_booking',
      description: 'Removes them.',
      input: z.object({ who: z.string() }),
      change: z.object({ email: z.string() }),
      surfaces: ['chat'],
      approval: 'ask',
      prepare: async () => ({ description: `Remove ${omar}.`, change: { email: omar } }),
      run: async (_, { email }) => {
        removed.push(email);
        return { receipts: [{ type: 'live', id: 'gone', text: 'Removed.' }] };
      },
    });
    const call = [{ name: 'make_booking', input: { who: 'Omar' } }];
    const asked = await agentOver(h, scriptedChat([planned], call).model, [tool]).run(ask());
    expect(asked.answer).toContain('Remove omar@acme.test.');

    omar = 'another-omar@acme.test';
    const chat = scriptedChat(reply('Done.'));
    await agentOver(h, chat.model, [tool]).run(ask({ question: 'yes' }));
    expect(removed).toEqual(['omar@acme.test']);
  });

  async function proposedBooking(h: ReadHarness, booking: ReturnType<typeof action>) {
    return agentOver(h, scriptedChat([planned], [book]).model, [booking.tool]).run(ask());
  }

  it('yes runs the action once, and the run answers from its receipt', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const out = await agentOver(h, scriptedChat(booked).model, [booking.tool]).run(
      ask({ question: 'Yes' }),
    );
    expect(out).toMatchObject({ runId: asked.runId, outcome: 'answered', answer: 'Booked.' });
    expect(booking.runs()).toBe(1);
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'applied' }]);
  });

  it('a yes in another language is read by the reply reader, and books once', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const replies = fakeConfirmationReader('yes');
    const out = await agentOver(
      h,
      scriptedChat(booked).model,
      [booking.tool],
      agentOperations,
      replies.reader,
    ).run(ask({ question: 'sí, dale' }));
    expect(out).toMatchObject({ runId: asked.runId, outcome: 'answered', answer: 'Booked.' });
    expect(replies.heard).toEqual([{ reply: 'sí, dale', expecting: 'decision' }]);
    expect(booking.runs()).toBe(1);
  });

  it.each([
    ['reads it as something else', fakeConfirmationReader('other')],
    [
      'fails',
      fakeConfirmationReader(new EaraError('unavailable', 'The model provider is unavailable')),
    ],
    [
      'is refused by the provider',
      fakeConfirmationReader(new Error('Model provider request failed (HTTP 400)')),
    ],
  ])('a reply the reader %s books nothing, and goes to the model', async (_, replies) => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const chat = scriptedChat(abstain);
    await agentOver(h, chat.model, [booking.tool], agentOperations, replies.reader).run(
      ask({ question: 'peut-être plus tard' }),
    );
    expect(lastUser(chat.inputs[0])).toEqual({
      role: 'user',
      content: '<reply_from_asker>\n"peut-être plus tard"\n</reply_from_asker>',
    });
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'declined' }]);
    expect(booking.runs()).toBe(0);
  });

  it('a plain yes, or a long message, never goes to the reader', async () => {
    const h = await readHarness();
    const booking = action();
    await proposedBooking(h, booking);
    const replies = fakeConfirmationReader('yes');
    const long = 'thanks, but first tell me who else is invited and whether the room has a screen';
    await agentOver(
      h,
      scriptedChat(abstain).model,
      [booking.tool],
      agentOperations,
      replies.reader,
    ).run(ask({ question: long }));
    await agentOver(
      h,
      scriptedChat(booked).model,
      [booking.tool],
      agentOperations,
      replies.reader,
    ).run(ask({ question: 'Yes' }));
    expect(replies.heard).toEqual([]);
    expect(booking.runs()).toBe(0);
  });

  it('a yes sent twice books once', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const broken: ChatModel = {
      version: 'agent@fake',
      step: async () => {
        throw new Error('the model broke after the booking');
      },
    };
    await expect(
      agentOver(h, broken, [booking.tool]).run(ask({ question: 'yes' })),
    ).rejects.toThrow();
    await agentOver(h, scriptedChat(abstain).model, [booking.tool]).run(ask({ question: 'yes' }));
    expect(booking.runs()).toBe(1);
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'applied' }]);
  });

  it("only the asker's yes approves", async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const linas = await agentOver(h, scriptedChat(reply('Hi')).model, [booking.tool]).run(
      ask({ scope: scopeOf(people.lina), question: 'yes' }),
    );
    expect(linas.runId).not.toBe(asked.runId);
    expect(booking.runs()).toBe(0);
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'proposed' }]);
  });

  it('no ends the run declined, nothing done', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const chat = scriptedChat(reply('unused'));
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask({ question: 'No' }));
    expect(out).toMatchObject({
      runId: asked.runId,
      outcome: 'declined',
      answer: "No problem, I'll leave it as it is.",
    });
    expect(chat.inputs).toHaveLength(0);
    expect(booking.runs()).toBe(0);
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'declined' }]);
  });

  it("a different reply goes to the model, and the proposal can't be approved after", async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const chat = scriptedChat(abstain);
    await agentOver(h, chat.model, [booking.tool]).run(ask({ question: 'make it 3 pm' }));
    expect(lastResults(chat.inputs[0])[0]?.output).toContain('Not done');
    expect(lastUser(chat.inputs[0])).toEqual({
      role: 'user',
      content: '<reply_from_asker>\n"make it 3 pm"\n</reply_from_asker>',
    });
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'declined' }]);
    expect(booking.runs()).toBe(0);
  });

  it('a yes after a day books nothing, and says it ran out', async () => {
    const h = await readHarness();
    const booking = action();
    await proposedBooking(h, booking);
    (h.deps.clock as FixedClock).advanceMs(25 * 60 * 60_000);
    const out = await agentOver(h, scriptedChat(reply('Hi')).model, [booking.tool]).run(
      ask({ question: 'yes' }),
    );
    expect(out.answer).toBe(
      "That one waited too long, so I didn't do it. Just ask me again if you still want it.",
    );
    expect(booking.runs()).toBe(0);
  });

  it('a yes sent again after the booking says it is booked, and books nothing more', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    await agentOver(h, scriptedChat(booked).model, [booking.tool]).run(ask({ question: 'yes' }));
    const chat = scriptedChat(reply('unused'));
    const again = await agentOver(h, chat.model, [booking.tool]).run(ask({ question: 'yes' }));
    expect(again).toMatchObject({ runId: asked.runId, answer: 'Booked "Pricing review".' });
    expect(chat.inputs).toHaveLength(0);
    expect(booking.runs()).toBe(1);
    expect(await operationsOf(asked.runId)).toHaveLength(1);
  });

  it('a yes that lost the race to another is carried out, not told it ran out', async () => {
    const h = await readHarness();
    const booking = action();
    await proposedBooking(h, booking);
    // Another job, with the same yes, approves it just before this one does.
    const racing: typeof agentOperations = {
      ...agentOperations,
      decide: async (scope, id, decision, now) => {
        await agentOperations.decide(scope, id, decision, now);
        return agentOperations.decide(scope, id, decision, now);
      },
    };
    const chat = scriptedChat(abstain);
    const out = await agentOver(h, chat.model, [booking.tool], racing).run(
      ask({ question: 'yes' }),
    );
    expect(out.answer).toContain('(The change you asked for was made.)');
    expect(booking.runs()).toBe(1);
    expect(lastResults(chat.inputs[0])[0]?.output).not.toContain('ran out');
  });

  it('a no to something already booked says it was booked', async () => {
    const h = await readHarness();
    const booking = action();
    const asked = await proposedBooking(h, booking);
    const id = await operationIdOf(asked.runId);
    const scope = scopeOf(people.sara);
    const now = h.deps.clock.now();
    // A yes booked it, then the run died before it was saved.
    await agentOperations.decide(scope, id, 'approved', now);
    await agentOperations.begin(scope, id, now);
    const receipt = {
      receipts: [{ type: 'live', id: 'event-1', text: 'Booked "Pricing review".' }],
    };
    await agentOperations.settle(scope, id, { status: 'applied', receipt }, now);
    const out = await agentOver(h, scriptedChat(abstain).model, [booking.tool]).run(
      ask({ question: 'no' }),
    );
    expect(out.answer).not.toBe("No problem, I'll leave it as it is.");
    expect(out.answer).toContain('Booked "Pricing review".');
  });

  it('a booking cut off is never tried again', async () => {
    const h = await readHarness();
    const booking = action({ fails: DOWN });
    const asked = await proposedBooking(h, booking);
    const chat = scriptedChat(abstain);
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask({ question: 'yes' }));
    expect(lastResults(chat.inputs[0])[0]?.output).toContain('may or may not have happened');
    expect(out.answer).toBe(en.approval.unsure);
    expect(await operationsOf(asked.runId)).toMatchObject([{ status: 'executing' }]);
    await agentOver(h, scriptedChat(abstain).model, [booking.tool]).run(ask({ question: 'yes' }));
    expect(booking.runs()).toBe(1);
  });

  it('with nothing saved, a yes still carries it out, and says so', async () => {
    const h = await readHarness();
    const booking = action();
    const tools = [booking.tool, calendarDay];
    const asked = await agentOver(
      h,
      scriptedChat([planned, { name: 'calendar_day', input: {} }], [book]).model,
      tools,
    ).run(ask());
    expect(asked.outcome).toBe('needs_approval');
    const chat = scriptedChat(reply('unused'));
    const out = await agentOver(h, chat.model, tools).run(ask({ question: 'yes' }));
    expect(out).toMatchObject({ runId: asked.runId, outcome: 'answered' });
    expect(out.answer).toContain('Booked "Pricing review".');
    expect(booking.runs()).toBe(1);
    expect(await runRow(asked.runId)).toMatchObject({ status: 'completed', outcome: 'answered' });
  });

  it('after a no, what they asked for is still there to change', async () => {
    const h = await readHarness();
    const tools = [action().tool, calendarDay];
    const steps = scriptedChat([planned, { name: 'calendar_day', input: {} }], [book]);
    await agentOver(h, steps.model, tools).run(ask());
    await agentOver(h, scriptedChat().model, tools).run(ask({ question: 'no' }));

    const chat = scriptedChat(abstain);
    await agentOver(h, chat.model, tools).run(ask({ question: 'ok book it, but at 4pm' }));
    const seen = JSON.stringify(lastUser(chat.inputs[0]));
    expect(seen).toContain('Book the pricing review');
    expect(seen).not.toContain('Free at 15:00');
  });

  it.each([
    [
      'an error written for them, as it is',
      new AskerError('forbidden', 'Reconnectez votre agenda.'),
      'Reconnectez votre agenda.',
    ],
    [
      'any other error, in fixed words',
      new EaraError('not_found', 'record not found'),
      fr.approval.failed,
    ],
  ])(
    'with nothing saved, a change that fails after the yes tells the asker %s',
    async (...given) => {
      const [, fails, said] = given;
      const h = await readHarness();
      const tools = [action({ fails }).tool, calendarDay];
      const french = { assistant: { ...UNNAMED_ASSISTANT, languages: ['fr'] } };
      const steps = scriptedChat([planned, { name: 'calendar_day', input: {} }], [book]);
      await agentOver(h, steps.model, tools).run(ask(french));

      const chat = scriptedChat(reply('unused'));
      const out = await agentOver(h, chat.model, tools).run(ask({ ...french, question: 'oui' }));
      expect(out.answer).toBe(said);
    },
  );

  it('a check that could not be made is never reported as maybe done', async () => {
    const h = await readHarness();
    const booking = action({ checkFails: DOWN });
    const chat = scriptedChat([planned], [book], abstain);
    const out = await agentOver(h, chat.model, [booking.tool]).run(ask());
    expect(lastResults(chat.inputs[2])[0]?.output).toContain('The calendar is unavailable');
    expect(lastResults(chat.inputs[2])[0]?.output).not.toContain('may or may not');
    expect(out.answer).not.toContain('may or may not');
    expect(await operationsOf(out.runId)).toEqual([]);
  });

  it('a change made before the run crashed is not made again by the retry', async () => {
    const h = await readHarness();
    const { tool, runs } = action({ approval: 'none' });
    let broken = true;
    const lookup = defineReadTool({
      name: 'look_up',
      description: 'Looks.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => {
        if (broken) throw new Error('bug');
        return { receipts: [] };
      },
    });
    const chat = scriptedChat([planned], [book, { name: 'look_up', input: {} }], booked);
    const agent = agentOver(h, chat.model, [tool, lookup]);
    const request = ask({ requestKey: 'k-twice' });

    await expect(agent.run(request)).rejects.toThrow('bug');
    broken = false;
    const out = await agent.run(request);

    expect(runs()).toBe(1);
    expect(out).toMatchObject({ outcome: 'answered', answer: 'Booked.' });
  });

  it('the next proposal says that the change before it was made', async () => {
    const h = await readHarness();
    const { tool } = action();
    const second = { name: 'make_booking', input: { title: 'Budget review' } };
    const agent = agentOver(h, scriptedChat([planned], [book], [second]).model, [tool]);
    await agent.run(ask());
    const out = await agent.run(ask({ question: 'yes' }));
    expect(out.outcome).toBe('needs_approval');
    expect(out.answer).toContain('(The change before this one was made.)');
  });

  it('a proposal that never reached the asker is sent again, not worked on', async () => {
    const h = await readHarness();
    const { tool } = action();
    const chat = scriptedChat([planned], [book]);
    const agent = agentOver(h, chat.model, [tool]);
    const request = ask({ requestKey: 'k-unsent' });
    const first = await agent.run(request);
    expect(await agent.run(request)).toMatchObject({
      runId: first.runId,
      answer: first.answer,
      outcome: 'needs_approval',
    });
    expect(chat.inputs).toHaveLength(2);
  });
});
