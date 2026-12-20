import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgJobQueue,
} from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { sequentialIds } from '@support/mocks/runtime.ts';
import { queueBriefings } from '@worker/briefing/queue.ts';
import { briefingHandler } from '@worker/jobs/handlers/briefing.ts';
import { runJobs } from '@worker/jobs/runner.ts';
import { afterAll, describe, expect, it, vi } from 'vitest';

// The daily briefing: the agent, run in the founder's own scope, sent to their Telegram.

const { app, owner, worker, close } = openDatabases();
// A linked chat is unique across workspaces: leave none behind for other files.
afterAll(async () => {
  await owner.deleteFrom('workspaces').where('id', '=', workspaceId).execute();
  await close();
});

const assistants = createPgAssistantStore(app);
const all = createPgAssistantDirectory(app);
/** Other workspaces may have briefings due (dev data): brief only this one's founder. */
const directory = {
  ...all,
  briefingCandidates: async () =>
    (await all.briefingCandidates()).filter((candidate) => candidate.workspaceId === workspaceId),
};

describe('the daily briefing', () => {
  it.each(['send', 'markBriefed'])('sends once even when %s needs a retry', async (failure) => {
    const h = await readHarness();
    await createMemoryWriter(h.deps).linkChannel(scopeOf(people.sara), {
      channel: 'telegram',
      externalRef: 'chat-briefing-sara',
      identity: { kind: 'telegram', value: '1001' },
    });
    await assistants.update(scopeOf(people.sara), {
      name: 'Nova',
      reportsTo: people.sara,
      timezone: 'Europe/Paris',
      briefingHour: 8,
    });
    const sent: Array<{ chatId: string; text: string }> = [];
    let failNext = failure === 'send';
    if (failure === 'markBriefed') {
      vi.spyOn(directory, 'markBriefed').mockRejectedValueOnce(new Error('database busy'));
    }
    const send = async (chatId: string, text: string) => {
      if (failNext) {
        failNext = false;
        throw new Error('telegram busy');
      }
      sent.push({ chatId, text });
    };
    // 08:30 in Paris, long before any real job: the test sees only its own.
    let now = new Date('2026-01-14T07:30:00Z');
    const clock = { now: () => now };
    const jobs = createPgJobQueue(app, sequentialIds(0x7900_0));
    const runner = {
      store: createPgJobStore(worker),
      handlers: {
        briefing: briefingHandler({
          directory,
          assistants,
          read: createMemoryReader(h.readDeps),
          calendar: null,
          assistantAddress: null,
          send,
          clock,
        }),
      },
      clock,
    };

    expect(await queueBriefings({ directory, jobs, clock })).toBe(1);
    expect(await runJobs(runner)).toEqual({ done: 0, retried: 1, failed: 0 });
    // Queued again on the next pass: the same day is the same job.
    expect(await queueBriefings({ directory, jobs, clock })).toBe(0);
    now = new Date('2026-01-14T07:31:00Z');
    expect(await runJobs(runner)).toEqual({ done: 1, retried: 0, failed: 0 });
    expect(await queueBriefings({ directory, jobs, clock })).toBe(0);

    expect(sent).toEqual([
      {
        chatId: 'chat-briefing-sara',
        text: "Hi Sara, here's Wednesday, January 14.\n\nNothing needs your attention today.",
      },
    ]);
    expect(await directory.briefingCandidates()).toMatchObject([{ lastBriefingOn: '2026-01-14' }]);
  });

  it('tells each person only what they can see, even when the calendar fails', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const sent: string[] = [];
    const handler = briefingHandler({
      directory: { ...directory, markBriefed: async () => {} },
      assistants,
      assistantAddress: null,
      read: createMemoryReader(h.readDeps),
      calendar: {
        meetingsOn: async () => {
          throw new Error('google is down');
        },
      },
      send: async (_chatId, text) => {
        sent.push(text);
      },
      clock: h.deps.clock,
    });
    for (const personId of [people.sara, people.lina]) {
      const payload = { scope: scopeOf(personId), chatId: '1', localDate: '2026-12-08' };
      await handler.run(
        { id: personId, kind: 'briefing', payload, state: null, attempts: 1 },
        { save: async () => {} },
      );
    }
    const [sara, lina] = sent;
    expect(sara).toContain('We moved the launch to January 20 (before: We launch on December 15)');
    expect(sara).toContain("I couldn't read your calendar");
    // Lina wasn't in the meeting that moved it.
    expect(lina).not.toContain('January 20');
  });

  it('goes to the founder’s private chat, never a group they linked', async () => {
    const h = await readHarness();
    const writer = createMemoryWriter(h.deps);
    await writer.linkChannel(scopeOf(people.sara), {
      channel: 'telegram',
      externalRef: '1001',
      identity: { kind: 'telegram', value: '1001' },
    });
    // A team group, linked later: Telegram group ids are negative.
    await writer.linkChannel(scopeOf(people.sara), {
      channel: 'telegram',
      externalRef: '-100200300',
    });
    await owner
      .updateTable('connections')
      .set({ created_at: new Date('2027-01-01T00:00:00Z') })
      .where('external_ref', '=', '-100200300')
      .execute();
    await assistants.update(scopeOf(people.sara), {
      reportsTo: people.sara,
      timezone: 'Europe/Paris',
      briefingHour: 8,
    });
    expect(await directory.briefingCandidates()).toMatchObject([{ telegramChatId: '1001' }]);
  });
});
