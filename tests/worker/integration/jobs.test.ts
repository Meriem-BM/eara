import { EaraError } from '@eara/core';
import { createPgJobQueue } from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { sequentialIds } from '@support/mocks/runtime.ts';
import type { JobHandler } from '@worker/common/types/jobs.ts';
import { runJobs } from '@worker/jobs/runner.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The worker's job loop over the real job table: retries with backoff, resumes from
// saved state, gives up for good after five tries or at once on a permanent error.

const { owner, app, worker, close } = openDatabases();
const KEY = 'runner-test:%';
afterAll(async () => {
  await owner.deleteFrom('jobs').where('dedupe_key', 'like', KEY).execute();
  await close();
});
beforeEach(async () => {
  await owner.deleteFrom('jobs').where('dedupe_key', 'like', KEY).execute();
});

const queue = createPgJobQueue(app, sequentialIds(0x7800_0));
const store = createPgJobStore(worker);
// Long before any real job, so a claim sees only this file's.
const start = new Date('2026-01-14T09:00:00Z');
const later = (ms: number) => new Date(start.getTime() + ms);

const enqueue = (key: string) =>
  queue.enqueue(
    {
      kind: 'assistant_email',
      dedupeKey: `runner-test:${key}`,
      workspaceId: null,
      payload: { emailId: key },
    },
    start,
  );
const row = (key: string) =>
  owner
    .selectFrom('jobs')
    .selectAll()
    .where('dedupe_key', '=', `runner-test:${key}`)
    .executeTakeFirstOrThrow();

function deps(handler: JobHandler<'assistant_email'>, now: Date) {
  return { store, handlers: { assistant_email: handler }, clock: { now: () => now } };
}

describe('the job runner', () => {
  it('retries a failing job with growing waits, then gives up and says so once', async () => {
    await enqueue('flaky');
    const gaveUp: string[] = [];
    const handler: JobHandler<'assistant_email'> = {
      run: async () => {
        throw new EaraError('channel_unavailable', 'down');
      },
      giveUp: async (job) => {
        gaveUp.push(job.id);
      },
    };
    const waits = [0, 30_000, 150_000, 750_000, 4_350_000];
    const runs = [];
    for (const wait of waits) {
      // Just before the wait is over, nothing is due.
      if (wait > 0)
        expect(await runJobs(deps(handler, later(wait - 1)))).toEqual({
          done: 0,
          retried: 0,
          failed: 0,
        });
      runs.push(await runJobs(deps(handler, later(wait))));
    }
    expect(runs.map((run) => run.failed)).toEqual([0, 0, 0, 0, 1]);
    expect(gaveUp).toHaveLength(1);
    expect(await row('flaky')).toMatchObject({
      status: 'failed',
      attempts: 5,
      last_error: 'channel_unavailable',
      payload: {},
    });
  });

  it('gives up at once on an error a retry cannot fix', async () => {
    await enqueue('broken');
    const handler: JobHandler<'assistant_email'> = {
      run: async () => {
        throw new EaraError('invalid_input', 'no message id');
      },
    };
    expect(await runJobs(deps(handler, start))).toEqual({ done: 0, retried: 0, failed: 1 });
    expect((await row('broken')).status).toBe('failed');
  });

  it('fails a job it cannot read, without running it', async () => {
    await enqueue('unreadable');
    await sql`UPDATE jobs SET payload = '{}' WHERE dedupe_key = 'runner-test:unreadable'`.execute(
      owner,
    );
    const handler: JobHandler<'assistant_email'> = {
      run: async () => {
        throw new Error('ran');
      },
    };
    expect(await runJobs(deps(handler, start))).toEqual({ done: 0, retried: 0, failed: 1 });
    expect(await row('unreadable')).toMatchObject({
      status: 'failed',
      last_error: 'invalid_input',
    });
  });

  it('stops, and tells nobody, once another worker has taken the job over', async () => {
    await enqueue('taken');
    let told = false;
    let wentOn = false;
    const handler: JobHandler<'assistant_email'> = {
      run: async (_, progress) => {
        await store.claim(['assistant_email'], later(60 * 60_000), 1, 60_000);
        await progress.save({ step: 1 }, null);
        wentOn = true;
      },
      giveUp: async () => {
        told = true;
      },
    };
    await runJobs(deps(handler, start));
    expect({ told, wentOn }).toEqual({ told: false, wentOn: false });
    expect(await row('taken')).toMatchObject({ status: 'running', attempts: 2, state: {} });
  });

  it('gives the failure handler the last checkpoint saved during this attempt', async () => {
    await enqueue('checkpoint');
    const seen: unknown[] = [];
    const handler: JobHandler<'assistant_email'> = {
      run: async (_, progress) => {
        await progress.save({ remembered: true, asked: false }, null);
        await progress.save({ remembered: true, asked: true }, null);
        throw new EaraError('not_found', 'missing answer');
      },
      giveUp: async (job) => {
        seen.push(job.state);
      },
    };

    await runJobs(deps(handler, start));
    expect(seen).toEqual([{ remembered: true, asked: true }]);
  });

  it('resumes where the failed run got to, and settles a job that finished', async () => {
    await enqueue('resume');
    const seen: unknown[] = [];
    let fail = true;
    const handler: JobHandler<'assistant_email'> = {
      run: async (job, progress) => {
        seen.push(job.state);
        await progress.save({ step: 1 }, null);
        if (fail) {
          fail = false;
          throw new Error('crashed');
        }
      },
    };
    expect(await runJobs(deps(handler, start))).toEqual({ done: 0, retried: 1, failed: 0 });
    expect(await runJobs(deps(handler, later(30_000)))).toEqual({ done: 1, retried: 0, failed: 0 });
    expect(seen).toEqual([{}, { step: 1 }]);
    expect((await row('resume')).status).toBe('done');
  });
});
