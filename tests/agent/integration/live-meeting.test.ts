import { UNNAMED_ASSISTANT } from '@agent/loop/setup/context.ts';
import { notesIn } from '@eara/agent';
import type { AgentRequest, MessageToTeammate, Scope } from '@eara/core';
import { agentOn } from '@support/harnesses/agent.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { type ScriptedStep, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

// What the agent may do for someone in a live meeting: write to teammates after a yes, and note
// the rest for later.

const ROOM = 'bot-1:1:';
const everyone = [people.sara, people.omar];
const inRoom = (personId: string): Scope => ({ ...scopeOf(personId), listenerIds: everyone });

const inMeeting = (overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: inRoom(people.sara),
  surface: 'voice',
  origin: 'voice',
  channelRef: `${ROOM}1`,
  question: 'Tell Lina the launch moved',
  place: { kind: 'group', name: 'Fernway weekly' },
  meeting: { roomRef: ROOM, title: 'Fernway weekly' },
  ...overrides,
});

const planned = (tool: string) => ({
  name: 'plan',
  input: { goal: 'Do it', finish: 'answer', steps: [{ tool, why: 'asked' }] },
});
const reply = [{ name: 'reply', input: { text: 'Done.' } }];
/** Says what a change did, citing it. */
const saying = (quote: string, ref = 'm1') => [
  {
    name: 'answer',
    input: { answer: 'Done.', abstained: false, citations: [{ ref, quote }] },
  },
];
const sending = (to: string): ScriptedStep[] => [
  [planned('send_message')],
  [{ name: 'send_message', input: { to, text: 'The launch moved.' } }],
];
const noting = (request: string, canDo = false): ScriptedStep[] => [
  [planned('note_for_later')],
  [{ name: 'note_for_later', input: { request, canDo } }],
];

function agentIn(h: ReadHarness, ...steps: ScriptedStep[]) {
  const sent: MessageToTeammate[] = [];
  const { model, inputs } = scriptedChat(...steps);
  const agent = agentOn(h, model, {
    teammates: {
      members: async () => [
        { personId: people.sara, name: 'Sara Lindqvist', email: 'sara@example.test' },
        { personId: people.lina, name: 'Lina Haddad', email: 'lina@example.test' },
      ],
      send: async (_scope, message) => void sent.push(message),
    },
  });
  return { agent, sent, inputs };
}

describe('a message to a teammate', () => {
  it('is read out first, and goes out once after a yes', async () => {
    const { agent, sent } = agentIn(await readHarness(), ...sending('Lina'), saying('on its way'));
    const asked = await agent.run(inMeeting());
    expect(asked.outcome).toBe('needs_approval');
    expect(asked.answer).toContain('Lina Haddad');
    expect(asked.answer).toContain('The launch moved.');
    expect(sent).toEqual([]);

    expect((await agent.run(inMeeting({ question: 'Yes' }))).outcome).toBe('answered');
    await agent.run(inMeeting({ question: 'Yes' }));
    expect(sent).toMatchObject([
      { to: people.lina, text: 'The launch moved.', meeting: 'Fernway weekly' },
    ]);
  });

  it('is read out in English, whatever language the company works in', async () => {
    const { agent, inputs } = agentIn(await readHarness(), ...sending('Lina'));
    const assistant = { ...UNNAMED_ASSISTANT, languages: ['fr'] };
    const { answer } = await agent.run(inMeeting({ assistant }));
    expect(answer).toContain('Shall I');
    expect(JSON.stringify(inputs[0])).not.toContain('"fr"');
  });

  it('does not go out on a yes from someone else, or after someone joined', async () => {
    const { agent, sent } = agentIn(await readHarness(), ...sending('Lina'), reply);
    expect((await agent.run(inMeeting())).outcome).toBe('needs_approval');
    await agent.run(inMeeting({ scope: inRoom(people.omar), question: 'Yes' }));
    await agent.run(inMeeting({ channelRef: 'bot-1:2:1', question: 'Yes' }));
    expect(sent).toEqual([]);
  });

  it('is only for members of the team', async () => {
    const { agent, sent } = agentIn(await readHarness(), ...sending('Fernway'), reply);
    const { outcome } = await agent.run(inMeeting());
    expect(outcome).not.toBe('needs_approval');
    expect(sent).toEqual([]);
  });

  it('is not offered in a chat', async () => {
    const { agent, inputs } = agentIn(await readHarness(), reply);
    await agent.run(inMeeting({ surface: 'chat', origin: 'telegram' }));
    const offered = inputs[0]?.tools.map(({ name }) => name) ?? [];
    expect(offered).not.toContain('send_message');
    expect(offered).not.toContain('note_for_later');
  });
});

describe('notes for after the meeting', () => {
  it('are kept at once, seen by nobody else, and can be dropped', async () => {
    const h = await readHarness();
    const { agent } = agentIn(
      h,
      ...noting('Book a call with Fernway', true),
      saying('Noted'),
      ...noting('Ask Dana for the contract'),
      saying('Noted'),
      [{ name: 'list_notes', input: {} }, planned('drop_note')],
      [{ name: 'drop_note', input: { ref: 'm1' } }],
      saying('Dropped', 'm3'),
    );
    await agent.run(inMeeting());
    await agent.run(inMeeting({ channelRef: `${ROOM}2` }));
    const notes = await notesIn(agentOperations, scopeOf(people.sara), 'bot-1:');
    expect(notes).toMatchObject([
      { request: 'Book a call with Fernway', canDo: true },
      { request: 'Ask Dana for the contract', canDo: false },
    ]);
    expect(await notesIn(agentOperations, scopeOf(people.omar), 'bot-1:')).toEqual([]);
    expect(await notesIn(agentOperations, scopeOf(people.sara), 'bot-2:')).toEqual([]);

    await agent.run(inMeeting({ channelRef: `${ROOM}3` }));
    const left = await notesIn(agentOperations, scopeOf(people.sara), 'bot-1:');
    expect(left.map(({ request }) => request)).toEqual(['Ask Dana for the contract']);
  });

  it('are not read out to someone who joined later', async () => {
    const { agent, inputs } = agentIn(
      await readHarness(),
      ...noting('Let Omar go'),
      saying('Noted'),
      [{ name: 'list_notes', input: {} }],
      reply,
    );
    await agent.run(inMeeting({ scope: scopeOf(people.sara) }));
    expect(await notesIn(agentOperations, scopeOf(people.sara), ROOM)).toHaveLength(1);
    await agent.run(
      inMeeting({
        channelRef: 'bot-1:12:1',
        meeting: { roomRef: 'bot-1:12:', title: 'Fernway weekly' },
      }),
    );
    expect(JSON.stringify(inputs.at(-1)?.messages)).not.toContain('Let Omar go');
  });
});

describe('a change made without asking', () => {
  it('is told of just before, and only when nothing is asked first', async () => {
    const told: number[] = [];
    const { agent } = agentIn(
      await readHarness(),
      ...noting('Book a call'),
      saying('Noted'),
      ...sending('Lina'),
    );
    const notes = () => notesIn(agentOperations, scopeOf(people.sara), 'bot-1:');
    const onChange = () => void told.push(1);
    await agent.run(inMeeting({ onChange }));
    expect(told).toHaveLength(1);
    expect(await notes()).toHaveLength(1);

    const { outcome } = await agent.run(inMeeting({ channelRef: `${ROOM}2`, onChange }));
    expect(outcome).toBe('needs_approval');
    expect(told).toHaveLength(1);
  });

  it('is not made when it was cancelled at the last moment', async () => {
    const cancelled = new AbortController();
    const h = await readHarness();
    const { model } = scriptedChat(...noting('Book a call'));
    const agent = agentOn(h, model, {
      operations: {
        ...agentOperations,
        triedBefore: async (...asked) => {
          const before = await agentOperations.triedBefore(...asked);
          cancelled.abort();
          return before;
        },
      },
    });
    const told: number[] = [];
    await agent.run(inMeeting({ signal: cancelled.signal, onChange: () => void told.push(1) }));
    expect(told).toEqual([]);
    expect(await notesIn(agentOperations, scopeOf(people.sara), 'bot-1:')).toEqual([]);
  });
});

it('starts nothing once it was cancelled', async () => {
  const cancelled = new AbortController();
  const [plan, note] = noting('Book a call');
  const { agent } = agentIn(await readHarness(), plan ?? [], () => {
    cancelled.abort();
    return Array.isArray(note) ? note : [];
  });
  await agent.run(inMeeting({ signal: cancelled.signal }));
  expect(await notesIn(agentOperations, scopeOf(people.sara), 'bot-1:')).toEqual([]);
});
