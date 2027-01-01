import { askWhoIsHere, turnedAwayIn } from '@eara/agent';
import { agentOn, ask } from '@support/harnesses/agent.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

// Eara asks whoever brought it to a call if the people there are who they say, in their own chat.

const CHAT = 'chat-sara';
const ID = testUuid(0x900);
const LINA = { name: 'Lina Haddad', isInviter: false, isTwice: false };
const YOU = { name: 'Sara', isInviter: true, isTwice: false };
const sara = scopeOf(people.sara);

async function asked(here = [YOU, LINA], isDelivered = true) {
  const h = await readHarness();
  const deps = { log: agentLog, operations: agentOperations, clock: h.deps.clock, ids: h.deps.ids };
  const question = {
    id: ID,
    botId: 'bot-1',
    title: 'Weekly studio sync',
    people: here,
    channel: 'telegram' as const,
    channelRef: CHAT,
    languages: ['en'],
  };
  const sent: string[] = [];
  const send = async (text: string) => {
    // Nobody can answer what hasn't arrived.
    expect(await agentOperations.get(sara, ID)).toBeNull();
    sent.push(text);
    return isDelivered;
  };
  await askWhoIsHere(deps, sara, question, send);
  const greets = { name: 'reply', input: { text: 'Hello.' } };
  const says = (
    words: string,
    personId: string = people.sara,
    channelRef = CHAT,
    step: { name: string; input: unknown } = greets,
  ) =>
    agentOn(h, scriptedChat([step]).model).run(
      ask(words, { scope: scopeOf(personId), origin: 'telegram', channelRef }),
    );
  const status = async () => (await agentOperations.get(sara, ID))?.status;
  const again = () => askWhoIsHere(deps, sara, question, send);
  return { text: sent[0], sent, says, status, again };
}

describe('who is in the call', () => {
  it('is settled by a yes in the chat it was asked in, without the model', async () => {
    const { text, sent, says, status, again } = await asked();
    expect(text).toContain('I see you and Lina Haddad in “Weekly studio sync”.');
    // The job may run twice.
    await again();
    expect(sent).toHaveLength(1);
    expect(await status()).toBe('proposed');
    expect((await says('yes')).answer).toContain('I can use what I remember');
    expect(await status()).toBe('applied');
  });

  it("is never settled by someone else's yes", async () => {
    const { says, status } = await asked();
    await says('yes', people.lina, 'chat-lina');
    await says('yes', people.lina);
    expect(await status()).toBe('proposed');
  });

  it('cannot be answered when it never arrived', async () => {
    const { says, status } = await asked([LINA], false);
    await says('yes');
    expect(await status()).toBeUndefined();
  });

  it.each([
    ['an answer', { name: 'reply', input: { text: 'Hello.' } }],
    ['nothing found', { name: 'answer', input: { citations: [], answer: '', abstained: true } }],
  ])('waits once they wrote about something else, and got %s', async (_what, step) => {
    const { says, status } = await asked();
    await says('What did we promise Brightlane about the contract?', people.sara, CHAT, step);
    expect(await status()).toBe('proposed');
    // By now a yes may be meant for what was said since.
    await says('yes');
    expect(await status()).toBe('proposed');
  });

  it('says when a name is there twice', async () => {
    const { text } = await asked([{ ...LINA, isTwice: true }]);
    expect(text).toContain('Lina Haddad (there twice)');
  });

  it('remembers who was turned away, until a later yes', async () => {
    const { says } = await asked();
    await says('no');
    expect(await turnedAwayIn(agentOperations, sara, 'bot-1')).toEqual(['Lina Haddad']);
    expect(await turnedAwayIn(agentOperations, sara, 'bot-2')).toEqual([]);
    const [no] = await agentOperations.aboutMeeting(sara, 'confirm_people', 'bot-1');
    if (no === undefined) throw new Error('nothing was asked');
    const input = { botId: 'bot-1', title: 'Weekly', people: [{ ...LINA, name: 'lina haddad' }] };
    const later = { ...no, input, status: 'applied' as const };
    const thenYes = { aboutMeeting: async () => [no, later] };
    expect(await turnedAwayIn(thenYes, sara, 'bot-1')).toEqual([]);
  });
});
