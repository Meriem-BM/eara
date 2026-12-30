import { followUpAfter } from '@eara/agent';
import type { AgentRequest, FollowUpChoice, FollowUpPlan } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { deleteThread } from '@memory/consolidation/forgetting/conversation.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { meeting } from '@support/fixtures/conversations.ts';
import { LINA, SARA } from '@support/fixtures/people.ts';
import { agentOn, ask } from '@support/harnesses/agent.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { agentLog, makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { drafting, fakeFollowUps, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

// The follow-up to a call with someone from outside: after the call, and later in a chat.

const JONAS = { name: 'Jonas Berg', email: 'jonas@client.test' };
const SECRET = 'Between us, Brightlane is about to cancel.';
const DRAFT = 'Hi Jonas,\n\nSo we start on March 3. Who signs on your side?\n\nSara';

/** An internal meeting with a secret in it, then a call with Jonas. */
async function afterCall(plans: FollowUpPlan[], choice?: FollowUpChoice) {
  const h = await readHarness();
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting('internal', [SARA, LINA], [[SARA.name, SECRET]]),
  );
  const { threadId } = await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'client',
      [SARA, LINA, JONAS],
      [
        [SARA.name, 'We can start on March 3.'],
        [JONAS.name, 'March 3 works.'],
      ],
      '2026-12-08T09:00:00Z',
    ),
  );
  const models = fakeFollowUps(plans, choice);
  const deps = {
    ...h.deps,
    reader: createMemoryReader(h.readDeps),
    log: agentLog,
    followUps: models.followUps,
  };
  const whenOver = (personId: string = people.sara) =>
    followUpAfter(deps, { scope: scopeOf(personId), threadId, languages: ['en'] });
  /** Sara asks in a private chat, and the model hands it to the tool. */
  const inChat = (question: string, request: Partial<AgentRequest> = {}, who = 'Jonas') => {
    const { model, inputs } = scriptedChat([{ name: 'draft_follow_up', input: { who } }]);
    const agent = agentOn(h, model, { followUps: models.followUps });
    return { reply: agent.run(ask(question, request)), inputs };
  };
  return { h, threadId, ...models, whenOver, inChat };
}

describe('after the call', () => {
  it('gives whoever sent Eara the draft that was picked, word for word', async () => {
    const { whenOver, read } = await afterCall([drafting('Hi Jonas, March 3 it is.', DRAFT)], {
      best: 1,
      missing: null,
    });
    const message = await whenOver();
    expect(message?.subject).toContain('Jonas Berg');
    expect(message?.text).toContain(DRAFT);
    expect(message?.emailText).toContain(DRAFT);
    expect(read[0]?.drafts).toHaveLength(2);
  });

  it('is written from that call alone, so nothing said elsewhere can get in', async () => {
    const { whenOver, written, read } = await afterCall([drafting(DRAFT)]);
    await whenOver();
    expect(JSON.stringify(written)).toContain('March 3 works.');
    expect(JSON.stringify([written, read])).not.toContain('Brightlane');
  });

  it('drops a draft with a fact nobody said, and has it written again', async () => {
    const invented = 'Hi Jonas, we start on March 10.';
    const { whenOver, written, read } = await afterCall([drafting(invented), drafting(DRAFT)]);
    expect((await whenOver())?.text).toContain(DRAFT);
    expect(written[1]?.problems).toEqual([expect.stringContaining('March 10')]);
    expect(read).toHaveLength(1);
  });

  it('never gives a draft that failed the check twice', async () => {
    const { whenOver, written } = await afterCall([drafting('Hi Jonas, we start on March 10.')]);
    const message = await whenOver();
    expect(message?.text).not.toContain('March 10');
    expect(written).toHaveLength(2);
  });

  it('says so when none is worth sending, or when something is missing', async () => {
    const nothing = { worthSending: false, reason: 'He has all he needs.', drafts: [] };
    expect((await (await afterCall([nothing])).whenOver())?.text).toContain('He has all he needs.');
    const silent = { ...nothing, reason: ' ' };
    expect((await (await afterCall([silent])).whenOver())?.text).toContain('I found nothing in it');

    const choice = { best: null, missing: 'Say who signs.' };
    const { whenOver } = await afterCall([drafting(DRAFT)], choice);
    const message = await whenOver();
    expect(message?.text).toContain('Say who signs.');
    expect(message?.text).not.toContain(DRAFT);
  });

  it('gives the draft and what to add to it, without a fact nobody said', async () => {
    const withMissing = async (missing: string) =>
      (await (await afterCall([drafting(DRAFT)], { best: 0, missing })).whenOver())?.text;
    const text = await withMissing('Add who signs on our side.');
    expect(text).toContain(DRAFT);
    expect(text).toContain('Add who signs on our side.');
    expect(await withMissing('Add the 500 you owe.')).not.toContain('500');
  });

  it('leaves alone someone who said nothing in it, or was not there', async () => {
    const { whenOver, written } = await afterCall([drafting(DRAFT)]);
    expect(await whenOver(people.lina)).toBeNull();
    expect(await whenOver(people.omar)).toBeNull();
    expect(written).toEqual([]);
  });

  it('is written once, however often the job runs', async () => {
    const { whenOver, written } = await afterCall([drafting(DRAFT)]);
    expect(await whenOver()).toEqual(await whenOver());
    expect(written).toHaveLength(1);
  });
});

describe('in a chat', () => {
  it('goes out as it was checked, with the changes the asker wrote themselves', async () => {
    const { whenOver, inChat, written } = await afterCall([
      drafting(DRAFT),
      drafting('Hi Jonas, March 3 then.'),
    ]);
    await whenOver();
    const { reply, inputs } = inChat('Shorter please');
    expect((await reply).answer).toContain('Hi Jonas, March 3 then.');
    expect((await reply).outcome).toBe('answered');
    // The agent sees what it sent, and the writer starts from it.
    expect(JSON.stringify(inputs[0]?.messages)).toContain('Who signs on your side?');
    expect(written[1]).toMatchObject({
      askerWords: ['Shorter please'],
      previous: expect.stringContaining(DRAFT),
    });
  });

  it('keeps what the asker added before when they ask for another change', async () => {
    const closed = 'Hi Jonas, March 3 it is. We are closed on December 24.';
    const { inChat } = await afterCall([drafting(closed)]);
    const answered = async (question: string) => (await inChat(question).reply).answer;
    expect(await answered('Follow up with Jonas, we are closed on December 24')).toContain(closed);
    expect(await answered('Shorter')).toContain(closed);
  });

  it('says so when there is no such call', async () => {
    const { inChat, written } = await afterCall([drafting(DRAFT)]);
    expect((await inChat('Follow up with Petra', {}, 'Petra').reply).answer).toContain('Petra');
    expect(written).toEqual([]);
  });

  it('is not offered where others read the answer', async () => {
    const { inChat } = await afterCall([drafting(DRAFT)]);
    const scope = { ...scopeOf(people.sara), listenerIds: [people.sara, people.lina] };
    const { reply, inputs } = inChat('Follow up with Jonas', { scope });
    await reply;
    expect(inputs[0]?.tools.map(({ name }) => name)).not.toContain('draft_follow_up');
  });

  it('forgets the draft with the call it came from', async () => {
    const { h, whenOver, threadId } = await afterCall([drafting(DRAFT)]);
    await whenOver();
    await makeOwner(people.sara);
    await deleteThread(h.deps, scopeOf(people.sara), threadId);
    expect(JSON.stringify(await agentLog.allTurns(scopeOf(people.sara)))).not.toContain('March 3');
  });
});
