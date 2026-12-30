import { UNNAMED_ASSISTANT } from '@agent/loop/setup/context.ts';
import type { AgentRequest, AgentRunTrace, StepInput } from '@eara/core';
import { createMemoryEditor, createMemoryWriter } from '@eara/memory';
import { ingestConversation } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { chat, said } from '@support/fixtures/conversations.ts';
import { agentOn, answeredBefore } from '@support/harnesses/agent.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { addContacts, addIdentity, makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// "That's wrong" and "forget that", in a private chat: a correction is made at once,
// forgetting waits for a yes, and neither the request nor the words come back as memory.

const sara = { name: 'Sara Lindqvist', telegram: '1001' };
const WRONG = 'The offsite is on March 3.';
const RIGHT = 'The offsite is on March 10.';

let h: ReadHarness;
let traced: AgentRunTrace[];
beforeEach(async () => {
  traced = [];
  h = await readHarness();
  await addIdentity(workspaceId, people.sara, sara.telegram, 'telegram');
  h.extracts(
    said({ kind: 'claim', quote: WRONG, speaker: sara.name, heldBy: sara.name, entities: [] }),
  );
  await ingestConversation(
    h.deps,
    scopeOf(people.sara),
    chat('sara-dm', [sara], [[sara, WRONG, 0]]),
  );
});

const ask = (question: string, overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'sara-dm',
  question,
  message: { channel: 'telegram', externalId: 'sara-dm:9' },
  ...overrides,
});

type Script = Parameters<typeof scriptedChat>;
function agentOver(...script: Script) {
  const { model, inputs } = scriptedChat(...script);
  const agent = agentOn(h, model, {
    editor: createMemoryEditor(h.deps),
    telemetry: { recordRun: (run) => traced.push(run) },
  });
  return { agent, inputs };
}

const plan = (tool: string) => ({
  name: 'plan',
  input: { goal: 'Put the offsite right', finish: 'answer', steps: [{ tool, why: 'asked' }] },
});
const search = {
  name: 'search_memory',
  input: { query: 'offsite', entities: [], people: [], kinds: [] },
};
const answer = (ref: string, quote: string, text: string) => [
  { name: 'answer', input: { citations: [{ ref, quote }], answer: text, abstained: false } },
];
const refOf = (input: StepInput, text: string): string => {
  for (const message of input.messages) {
    if (message.role !== 'tool') continue;
    for (const { output } of message.results) {
      const items: { ref: string; text: string }[] = JSON.parse(output).items ?? [];
      const found = items.find((item) => item.text.includes(text));
      if (found !== undefined) return found.ref;
    }
  }
  throw new Error(`nothing returned says "${text}"`);
};

/** The request itself, waiting in the buffer as the channel leaves it. */
async function buffer(text: string) {
  const writer = createMemoryWriter(h.deps);
  const { connectionId } = await writer.linkChannel(scopeOf(people.sara), {
    channel: 'telegram',
    externalRef: 'sara-dm',
  });
  const [message] = chat('sara-dm', [sara], [[sara, text, 5]], 9).messages;
  if (message === undefined) throw new Error('no message');
  await writer.bufferMessage(
    { connectionId, workspaceId, ownerId: people.sara },
    {
      channel: 'telegram',
      threadExternalId: 'sara-dm',
      title: null,
      audience: [message.sender],
      message,
    },
  );
  return () =>
    writer.drainThread({
      workspaceId,
      connectionId,
      ownerId: people.sara,
      threadExternalId: 'sara-dm',
    });
}

const live = async () =>
  (await h.read()).records
    .filter((r) => r.retractedAt === null)
    .map((r) => [r.content, r.closedAt]);

const keptAbout = (runId: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query(
      `SELECT r.question, r.answer, r.state, r.citations,
              (SELECT json_agg(s.input) FROM agent_steps s
               WHERE s.run_id = r.id AND s.kind = 'tool') AS steps,
              (SELECT json_agg(o) FROM agent_operations o WHERE o.run_id = r.id) AS operations
       FROM agent_runs r WHERE r.id = $1`,
      [runId],
    );
    return JSON.stringify(rows);
  });

describe('correcting a memory in a chat', () => {
  const fix = (ref: string, words = "it's March 10") => [
    { name: 'correct_memory', input: { refs: [ref], correction: words, content: RIGHT } },
  ];

  it('is done at once, answered from the new version, and the request is not a note', async () => {
    const question = "No, that's wrong, it's March 10";
    const drain = await buffer(question);
    const { agent } = agentOver(
      [plan('correct_memory'), search],
      (input) => fix(refOf(input, WRONG)),
      (input) => answer(refOf(input, RIGHT), 'March 10', "Oh, I had that wrong! It's March 10."),
    );

    const out = await agent.run(ask(question));

    expect(out).toMatchObject({
      outcome: 'answered',
      answer: "Oh, I had that wrong! It's March 10.",
    });
    expect(out.citations).toMatchObject([{ source: { threadTitle: 'Correction' } }]);
    expect(await live()).toEqual([
      [WRONG, h.deps.clock.now()],
      [RIGHT, null],
    ]);
    expect(await drain()).toEqual({ processed: 0 });
  });

  it("is refused when the words aren't the asker's own", async () => {
    const { agent, inputs } = agentOver(
      [plan('correct_memory'), search],
      (input) => fix(refOf(input, WRONG)),
      (input) => answer(refOf(input, WRONG), 'March 3', 'It is on March 3.'),
    );
    await agent.run(ask('When is the offsite?'));
    expect(JSON.stringify(inputs[2]?.messages)).toContain('invalid_input');
    expect(await live()).toEqual([[WRONG, null]]);
  });

  it('is not offered where others read along', async () => {
    const { agent, inputs } = agentOver([{ name: 'reply', input: { text: 'Hi!' } }]);
    await agent.run(
      ask('hi', { scope: { ...scopeOf(people.sara), listenerIds: [people.sara, people.lina] } }),
    );
    const offered = JSON.stringify(inputs[0]);
    expect(offered).toContain('search_memory');
    expect(offered).not.toMatch(/correct_memory|forget_/);
  });
});

describe('forgetting a memory in a chat', () => {
  const propose = () =>
    agentOver([plan('forget_memory'), search], (input) => [
      { name: 'forget_memory', input: { refs: [refOf(input, WRONG)], messages: [] } },
    ]);

  it('asks first, showing what goes; a yes forgets it, and the run keeps none of its words', async () => {
    const question = 'Forget what I said about the offsite on March 3';
    const drain = await buffer(question);
    const asked = await propose().agent.run(ask(question));
    expect(asked).toMatchObject({
      outcome: 'needs_approval',
      answer: `I'll forget this for good: “${WRONG}”\n\nShall I go ahead?`,
    });
    expect(await live()).toEqual([[WRONG, null]]);
    expect(await drain()).toEqual({ processed: 0 });

    const { agent } = agentOver((input) =>
      answer(refOf(input, 'Forgotten'), 'Forgotten', "Done, it's gone."),
    );
    const out = await agent.run(
      ask('yes', { message: { channel: 'telegram', externalId: 'sara-dm:10' } }),
    );

    expect(out).toMatchObject({
      runId: asked.runId,
      outcome: 'answered',
      answer: "Done, it's gone.",
    });
    expect(await live()).toEqual([]);
    expect(await keptAbout(asked.runId)).not.toMatch(/offsite|March/);
    expect(JSON.stringify(traced.at(-1))).not.toMatch(/offsite|March/);
  });

  it('asked which one first, the request is still not kept as a note', async () => {
    const question = 'Forget what I told you';
    const drain = await buffer(question);
    const { agent } = agentOver(
      [plan('forget_memory'), search],
      [{ name: 'clarify', input: { question: 'The offsite date?' } }],
    );
    expect(await agent.run(ask(question))).toMatchObject({ outcome: 'needs_clarification' });
    expect(await drain()).toEqual({ processed: 0 });
  });

  it('a no leaves it', async () => {
    await propose().agent.run(ask('Forget the offsite date'));
    const out = await agentOver().agent.run(ask('no'));
    expect(out.outcome).toBe('declined');
    expect(await live()).toEqual([[WRONG, null]]);
  });

  it('words said only in the request itself are forgotten too, from the run as well', async () => {
    const question = 'I earn 4321, forget that';
    const drain = await buffer(question);
    const forget = { name: 'forget_memory', input: { refs: [], messages: ['I earn 4321'] } };
    const asked = await agentOver([plan('forget_memory'), forget]).agent.run(ask(question));
    expect(asked.outcome).toBe('needs_approval');

    const { agent } = agentOver((input) =>
      answer(refOf(input, 'Forgotten'), 'Forgotten', "Done, it's gone."),
    );
    const out = await agent.run(
      ask('yes', { message: { channel: 'telegram', externalId: 'sara-dm:10' } }),
    );

    expect(out).toMatchObject({ outcome: 'answered', answer: "Done, it's gone." });
    expect(await keptAbout(asked.runId)).not.toContain('4321');
    expect(await drain()).toEqual({ processed: 0 });
  });

  it('words from an earlier message are gone from what a later run can quote', async () => {
    await buffer('I earn 4321');
    await answeredBefore(h, scopeOf(people.sara), {
      question: 'I earn 4321',
      answer: 'Got it.',
      channelRef: 'sara-dm',
    });
    // Said again by Eara, in words nobody asked it to forget.
    await answeredBefore(h, scopeOf(people.sara), {
      question: 'What is my pay?',
      answer: 'You make €4,321.',
      channelRef: 'sara-dm',
    });
    const next = (text: string, id: number) =>
      ask(text, { message: { channel: 'telegram', externalId: `sara-dm:${id}` } });
    const shownNext = async () => {
      const { agent, inputs } = agentOver([{ name: 'reply', input: { text: 'Hi.' } }]);
      await agent.run(next('hi', 10));
      return JSON.stringify(inputs[0]?.messages);
    };
    expect(await shownNext()).toMatch(/4,?321/);

    const forget = { name: 'forget_memory', input: { refs: [], messages: ['I earn 4321'] } };
    await agentOver([plan('forget_memory'), forget]).agent.run(next('forget what I earn', 11));
    const done = await agentOver((input) =>
      answer(refOf(input, 'Forgotten'), 'Forgotten', "Done, it's gone."),
    ).agent.run(next('yes', 12));
    expect(done.outcome).toBe('answered');

    expect(await shownNext()).not.toMatch(/4,?321/);
  });

  it('a yes forgets it even when the run kept nothing, as after reading a calendar', async () => {
    const asked = await propose().agent.run(ask('Forget the offsite date'));
    await withAdmin((client) =>
      client.query('UPDATE agent_runs SET state = NULL, state_version = NULL WHERE id = $1', [
        asked.runId,
      ]),
    );
    const out = await agentOver().agent.run(ask('yes'));
    expect(out).toMatchObject({ outcome: 'answered', answer: 'Forgotten for good.' });
    expect(await live()).toEqual([]);
  });

  it('a company that works in French reads what goes, and that it went, in French', async () => {
    const assistant = { ...UNNAMED_ASSISTANT, languages: ['fr'] };
    const asked = await propose().agent.run(ask('Oublie la date du séminaire', { assistant }));
    expect(asked.answer).toBe(`Je vais oublier ceci définitivement : « ${WRONG} »\n\nJe le fais ?`);
    await withAdmin((client) =>
      client.query('UPDATE agent_runs SET state = NULL, state_version = NULL WHERE id = $1', [
        asked.runId,
      ]),
    );
    const out = await agentOver().agent.run(ask('oui', { assistant }));
    expect(out).toMatchObject({ outcome: 'answered', answer: "C'est oublié, définitivement." });
  });
});

describe('merging two people in a chat', () => {
  const contact = testUuid(0xb1);
  const realIdOf = async () =>
    (await h.read()).people.find((person) => person.id === contact)?.mergedInto;

  it('asks first, showing who will see more; a yes merges them, and it is not kept as a note', async () => {
    await makeOwner(people.sara);
    await addContacts(workspaceId, [{ id: contact, name: 'Omar H.' }]);
    const question = 'Omar H. is Omar Said';
    const drain = await buffer(question);
    const merge = {
      name: 'merge_duplicates',
      input: { kind: 'people', duplicate: 'Omar H.', real: 'Omar Said' },
    };
    const asked = await agentOver([plan('merge_duplicates')], [merge]).agent.run(ask(question));
    expect(asked.outcome).toBe('needs_approval');
    expect(asked.answer).toContain('They will see everything Omar H. was part of');
    expect(await realIdOf()).toBeNull();

    const { agent } = agentOver((input) =>
      answer(refOf(input, 'now one'), 'now one', 'Got it, same person!'),
    );
    const yes = { message: { channel: 'telegram', externalId: 'sara-dm:10' } } as const;
    expect(await agent.run(ask('yes', yes))).toMatchObject({ outcome: 'answered' });
    expect(await realIdOf()).toBe(people.omar);
    expect(await drain()).toEqual({ processed: 0 });
  });
});
