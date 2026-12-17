import { createAgent } from '@eara/agent';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgJobQueue,
} from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { agentLog } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { sequentialIds } from '@support/mocks/runtime.ts';
import { briefingJobs, queueBriefings } from '@worker/briefing/run.ts';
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
    const abstain = { name: 'answer', input: { citations: [], answer: '', abstained: true } };
    const chat = scriptedChat([abstain], [abstain]);
    const agent = createAgent({
      model: chat.model,
      reader: createMemoryReader(h.readDeps),
      log: agentLog,
      clock: h.deps.clock,
      ids: h.deps.ids,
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
      handlers: { briefing: briefingJobs({ directory, assistants, agent, send }) },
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
      { chatId: 'chat-briefing-sara', text: 'Nothing needs your attention today.' },
    ]);
    const runs = await owner
      .selectFrom('agent_runs')
      .select(['origin', 'person_id'])
      .where('workspace_id', '=', workspaceId)
      .execute();
    expect(runs).toHaveLength(failure === 'send' ? 2 : 1);
    for (const run of runs) expect(run).toEqual({ origin: 'briefing', person_id: people.sara });
    expect(await directory.briefingCandidates()).toMatchObject([{ lastBriefingOn: '2026-01-14' }]);
    const first = chat.inputs[0]?.messages[0];
    expect(first?.role === 'user' ? first.content : '').toContain('"name":"Nova"');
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
