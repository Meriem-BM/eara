import { DBOS } from '@dbos-inc/dbos-sdk';
import { EaraError } from '@eara/core';
import { createPgJobQueue } from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases, testEnv } from '@support/db.ts';
import type { JobHandlers } from '@worker/common/types/jobs.ts';
import { startJobs } from '@worker/jobs/start.ts';
import type { JobEngine } from '@worker/jobs/types/engine.ts';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Jobs queued as the API does (app_user) and run as the worker does (memory_worker), over
// DBOS's real tables: retries, crashes, order, and what is kept of them.

vi.setConfig({ testTimeout: 20_000 });

const { owner, app, worker, close } = openDatabases();
const clock = { now: () => new Date('2026-01-14T09:00:00Z') };
const queue = createPgJobQueue(app, { uuid: () => crypto.randomUUID() });
const store = createPgJobStore(worker);

const clear = async () => {
  await owner.deleteFrom('jobs').execute();
  await sql`TRUNCATE dbos.workflow_status, dbos.workflow_input, dbos.workflow_output,
                     dbos.operation_outputs CASCADE`.execute(owner);
};
beforeEach(clear);
/** As a crash does: nothing running here is waited for. */
const crash = () => DBOS.shutdown({ deregister: true });
afterEach(crash);
afterAll(async () => {
  await clear();
  await close();
});

/** Tries again at once, three times in all. The real waits are `retryWait`'s. */
const waitAfter = (error: string, tries: number) =>
  error === 'invalid_input' || tries === 3 ? null : 0;
const start = (handlers: JobHandlers): Promise<JobEngine> =>
  startJobs(testEnv.DATABASE_WORKER_URL, { store, handlers, clock, waitAfter });

const email = (emailId: string) =>
  queue.enqueue(
    { kind: 'assistant_email', dedupeKey: emailId, workspaceId: null, payload: { emailId } },
    clock.now(),
  );
let messages = 0;
const chat = (chatId: string, text: string) => {
  messages += 1;
  return queue.enqueue(
    {
      kind: 'telegram_reply',
      dedupeKey: `message-${messages}`,
      workspaceId: null,
      payload: { chatId, text },
    },
    clock.now(),
  );
};
const row = (key: string) =>
  owner.selectFrom('jobs').selectAll().where('dedupe_key', '=', key).executeTakeFirstOrThrow();
const until = (check: () => unknown) => vi.waitFor(check, { timeout: 15_000, interval: 50 });
const ends = (key: string, status: string) =>
  until(async () => expect((await row(key)).status).toBe(status));
/** A door that stays shut until the test opens it. */
const gate = () => {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
};

describe('running jobs', () => {
  it('goes on from what a failed try saved, then says once that it gave up', async () => {
    const seen: unknown[] = [];
    const gaveUp: unknown[] = [];
    await email('flaky');
    await start({
      assistant_email: {
        run: async (job, progress) => {
          seen.push(job.state);
          await progress.save({ step: seen.length }, null);
          throw new EaraError('channel_unavailable', 'down');
        },
        giveUp: async (job) => {
          gaveUp.push(job.state);
        },
      },
    });
    await ends('flaky', 'failed');
    expect(seen).toEqual([{}, { step: 1 }, { step: 2 }]);
    expect(gaveUp).toEqual([{ step: 3 }]);
    expect(await row('flaky')).toMatchObject({
      last_error: 'channel_unavailable',
      payload: {},
      state: {},
    });
  });

  it('finishes a job that a crash cut off, from where it got to', async () => {
    const reached = gate();
    await email('cut-off');
    await start({
      assistant_email: {
        run: async (_, progress) => {
          await progress.save({ remembered: true }, null);
          reached.open();
          await new Promise(() => {});
        },
      },
    });
    await reached.opened;
    await crash();

    const seen: unknown[] = [];
    await start({
      assistant_email: {
        run: async (job) => {
          seen.push(job.state);
        },
      },
    });
    await ends('cut-off', 'done');
    expect(seen).toEqual([{ remembered: true }]);
  });

  it('fails a job it cannot read, without running it', async () => {
    await email('unreadable');
    await sql`UPDATE jobs SET payload = '{}'`.execute(owner);
    const run = vi.fn(async () => {});
    await start({ assistant_email: { run } });
    await ends('unreadable', 'failed');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('who waits for whom', () => {
  it('answers a chat while every background slot is busy with a slow email', async () => {
    const emails = gate();
    let started = 0;
    const replied: string[] = [];
    for (const key of ['slow-1', 'slow-2', 'slow-3', 'slow-4']) await email(key);
    await start({
      assistant_email: {
        run: () => {
          started += 1;
          return emails.opened;
        },
      },
      telegram_reply: {
        run: async (job) => {
          replied.push(job.payload.chatId);
        },
      },
    });
    await until(() => expect(started).toBe(3));
    await chat('chat-1', 'Hello');
    await until(() => expect(replied).toEqual(['chat-1']));
    expect(started).toBe(3);
    emails.open();
    await until(() => expect(started).toBe(4));
  });

  it('handles one conversation in order, and holds up no other', async () => {
    const first = gate();
    const handled: string[] = [];
    await chat('chat-1', 'first');
    // Order is by the millisecond a message arrived in.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await chat('chat-1', 'second');
    await chat('chat-2', 'elsewhere');
    await start({
      telegram_reply: {
        run: async (job) => {
          const text = 'text' in job.payload ? job.payload.text : '';
          if (text === 'first') await first.opened;
          handled.push(text);
        },
      },
    });
    await until(() => expect(handled).toEqual(['elsewhere']));
    // Long enough for the engine to have looked for work again.
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(handled).toEqual(['elsewhere']);
    first.open();
    await until(() => expect(handled).toEqual(['elsewhere', 'first', 'second']));
  });
});

describe('what is kept', () => {
  it('gives the engine ids and codes only, never what was written', async () => {
    await chat('chat-1', 'words nobody else may read');
    await start({
      telegram_reply: {
        run: async (job) => {
          throw new Error(`could not send ${JSON.stringify(job.payload)}`);
        },
      },
    });
    await until(async () =>
      expect(await owner.selectFrom('jobs').select('status').execute()).toEqual([
        { status: 'failed' },
      ]),
    );
    const { rows } = await sql<{ kept: string }>`
      SELECT concat((SELECT string_agg(t::text, '') FROM dbos.workflow_status t),
                    (SELECT string_agg(t::text, '') FROM dbos.workflow_input t),
                    (SELECT string_agg(t::text, '') FROM dbos.workflow_output t),
                    (SELECT string_agg(t::text, '') FROM dbos.operation_outputs t)) AS kept`.execute(
      owner,
    );
    expect(rows[0]?.kept).toContain('give up');
    expect(rows[0]?.kept).not.toContain('words nobody');
  });

  it('removes the record of old runs', async () => {
    await email('old');
    const engine = await start({ assistant_email: { run: async () => {} } });
    await ends('old', 'done');
    await until(async () =>
      expect(await engine.prune(new Date(Date.now() + 60_000))).toBeGreaterThan(0),
    );
    const { rows } = await sql`SELECT 1 FROM dbos.workflow_status`.execute(owner);
    expect(rows).toEqual([]);
  });

  it("is closed to the role that serves people: DBOS's tables", async () => {
    await expect(sql`SELECT 1 FROM dbos.workflow_status`.execute(app)).rejects.toThrow(
      'permission denied',
    );
  });

  it("waits for a service that isn't set up, without using up its tries", async () => {
    await email('no-service');
    let waited = 0;
    const waits = (error: string, tries: number) => {
      if (error !== 'no_handler') return waitAfter(error, tries);
      waited += 1;
      expect(tries).toBe(1);
      return 0;
    };
    await startJobs(testEnv.DATABASE_WORKER_URL, { store, handlers: {}, clock, waitAfter: waits });
    await until(() => expect(waited).toBeGreaterThan(4));
    expect(await row('no-service')).toMatchObject({ status: 'pending' });
    await crash();

    let tries = 0;
    await start({
      assistant_email: {
        run: async () => {
          tries += 1;
          if (tries < 3) throw new EaraError('channel_unavailable', 'down');
        },
      },
    });
    await ends('no-service', 'done');
    expect(tries).toBe(3);
  });

  it('ends a job that keeps taking the worker down, and tells who waits for it', async () => {
    const reached = gate();
    const gaveUp: string[] = [];
    await email('deadly');
    const handlers: JobHandlers = {
      assistant_email: {
        run: async () => {
          reached.open();
          await new Promise(() => {});
        },
        giveUp: async (job) => {
          gaveUp.push(job.payload.emailId);
        },
      },
    };
    await start(handlers);
    await reached.opened;
    await crash();
    // As many crashes as it is allowed, all at once.
    await sql`UPDATE dbos.workflow_status SET recovery_attempts = 50`.execute(owner);
    const engine = await start(handlers);

    await until(async () => {
      await engine.endCrashed();
      expect(gaveUp).toEqual(['deadly']);
    });
    expect(await row('deadly')).toMatchObject({ status: 'failed', last_error: 'crashed' });
    await engine.endCrashed();
    expect(gaveUp).toEqual(['deadly']);
  });
});
