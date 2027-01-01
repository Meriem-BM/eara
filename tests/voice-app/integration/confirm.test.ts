import { JOBS, type JobQueue, type NewJob } from '@eara/core';
import { agentOn, ask } from '@support/harnesses/agent.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { createAskWhoIsThere } from '@voice-app/confirm.ts';
import { confirmPeopleHandler } from '@worker/jobs/handlers/confirm.ts';
import { expect, it } from 'vitest';

// The question leaves the call, reaches the private chat, and its answer comes back: through the
// real database, with the chat and the queue left out.

const sara = scopeOf(people.sara);
const call = {
  scope: sara,
  botId: 'bot-1',
  title: 'Weekly studio sync',
  people: [{ name: 'Lina Haddad', isInviter: false, isTwice: false }],
};

async function setUp(chat: { channel: 'discord'; ref: string } | null) {
  const h = await readHarness();
  const { clock, ids } = h.deps;
  const sent: string[] = [];
  const handler = confirmPeopleHandler({
    team: { privateChat: async () => chat },
    assistants: { get: async () => ({ languages: ['en'] }) as never },
    agentLog,
    operations: agentOperations,
    tell: async (_chat, text) => sent.push(text) > 0,
    clock,
    ids,
  });
  const queued: NewJob[] = [];
  const jobs: JobQueue = {
    enqueue: async (job) => {
      queued.push(job);
      const payload = JOBS.confirm_people.parse(job.payload);
      const ready = { id: 'job-1', kind: 'confirm_people' as const, state: {}, payload };
      await handler.run(ready, { save: async () => {} });
      return 'queued';
    },
  };
  const waits = { askAfterMs: 20, lookEveryMs: 5 };
  const askWhoIsThere = createAskWhoIsThere({
    jobs,
    operations: agentOperations,
    clock,
    ids,
    log: () => {},
    ...waits,
  });
  const says = (words: string) =>
    agentOn(h, scriptedChat([]).model).run(
      ask(words, { origin: 'discord', channelRef: 'discord:dm-1' }),
    );
  return { askWhoIsThere, says, sent, queued };
}

it.each([
  ['yes', true],
  ['no', false],
])('a "%s" in the private chat reaches the call', async (words, isYes) => {
  const { askWhoIsThere, says, sent } = await setUp({ channel: 'discord', ref: 'dm-1' });
  const answer = askWhoIsThere(call, new AbortController().signal);
  await expect.poll(() => sent).toEqual([expect.stringContaining('I see Lina Haddad')]);
  await says(words);
  expect(await answer).toBe(isYes);
});

it('asks nobody about a room that changed at once, and waits without a chat to ask in', async () => {
  const { askWhoIsThere, sent, queued } = await setUp(null);
  const changed = new AbortController();
  const first = askWhoIsThere(call, changed.signal);
  changed.abort();
  await expect(first).rejects.toThrow();
  expect(queued).toEqual([]);

  const over = new AbortController();
  const second = askWhoIsThere(call, over.signal);
  await expect.poll(() => queued).toHaveLength(1);
  over.abort();
  await expect(second).rejects.toThrow();
  expect(sent).toEqual([]);
});
