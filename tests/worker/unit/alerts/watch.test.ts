import type { Health } from '@eara/core';
import { fixedClock } from '@support/mocks/runtime.ts';
import { createWatch } from '@worker/alerts/watch.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// When the person running Eara is messaged, and when they are left alone.

const MINUTE = 60_000;
const START = new Date('2026-12-23T10:00:00Z');
const WELL: Health = {
  oldestJob: null,
  oldestMessage: null,
  modelFailures: 40,
  costToday: 0.2,
  unpricedToday: 0,
  answers: 10,
  failedAnswers: 1,
  slowAnswers: 2,
  unhelpful: 1,
};

let clock: ReturnType<typeof fixedClock>;
let health: Health;
let failed: Array<{ kind: string; error: string; count: number }>;
let sent: string[];
let sendFails: boolean;
let pass: () => Promise<void>;

beforeEach(() => {
  clock = fixedClock(START);
  health = WELL;
  failed = [];
  sent = [];
  sendFails = false;
  pass = createWatch({
    health: { read: async () => health, failedJobs: async () => failed },
    send: async (text) => {
      if (sendFails) throw new Error('telegram is down');
      sent.push(text);
    },
    dailyCostUsd: 5,
    clock,
  });
});

const later = async (minutes: number) => {
  clock.advanceMs(minutes * MINUTE);
  await pass();
};

describe('alerts', () => {
  it('says nothing while all is well', async () => {
    await pass();
    await later(5);
    expect(sent).toEqual([]);
  });

  it('says once that jobs wait, again a day later, and when it is over', async () => {
    health = { ...WELL, oldestJob: new Date(START.getTime() - 20 * MINUTE) };
    await pass();
    await later(5);
    expect(sent).toEqual(['Jobs are piling up: the oldest has waited 20 minutes.']);

    await later(24 * 60);
    expect(sent).toHaveLength(2);

    health = WELL;
    await later(5);
    await later(5);
    expect(sent.slice(2)).toEqual(['Over: jobs are no longer piling up.']);
  });

  it('says when messages have waited more than a day to be remembered', async () => {
    health = { ...WELL, oldestMessage: new Date(START.getTime() - 25 * 60 * MINUTE) };
    await pass();
    expect(sent).toEqual(["Messages aren't becoming memory: the oldest has waited 25 hours."]);
  });

  it('counts only the model failures of the last 15 minutes', async () => {
    await pass();
    health = { ...WELL, modelFailures: 44 };
    await later(5);
    expect(sent).toEqual([]);
    health = { ...WELL, modelFailures: 45 };
    await later(5);
    expect(sent).toEqual(['The model keeps failing: 5 failed calls in the last 15 minutes.']);
    await later(20);
    expect(sent.at(-1)).toBe('Over: the model is answering again.');
  });

  it("says when the day's cost is high, and what the sum leaves out", async () => {
    health = { ...WELL, costToday: 5.254, unpricedToday: 12 };
    await pass();
    expect(sent).toEqual([
      'Models have cost $5.25 today; the alert is set at $5. Not counted: 12 calls to a model without a known price.',
    ]);
    // Midnight ends it: nothing was solved, so nothing is said.
    health = WELL;
    await later(5);
    expect(sent).toHaveLength(1);
  });

  it('says when answers fail, are slow or get a 👎, but not over one or two', async () => {
    health = { ...WELL, answers: 2, failedAnswers: 2, slowAnswers: 2, unhelpful: 2 };
    await pass();
    expect(sent).toEqual([]);
    health = { ...WELL, answers: 10, failedAnswers: 3, slowAnswers: 5, unhelpful: 3 };
    await later(5);
    expect(sent).toEqual([
      [
        'Answers are failing: 3 of 10 in the last hour.',
        'Answers are slow: 5 of 10 took over 30 seconds in the last hour.',
        '3 replies got a 👎 in the last day.',
      ].join('\n'),
    ]);
  });

  it('names the jobs that failed for good, in one message', async () => {
    failed = [
      { kind: 'assistant_email', error: 'unavailable', count: 2 },
      { kind: 'telegram_reply', error: 'channel_unavailable', count: 1 },
    ];
    await pass();
    expect(sent).toEqual([
      '3 jobs failed for good: assistant_email (unavailable) ×2, telegram_reply (channel_unavailable) ×1.',
    ]);
  });

  it('tries again when an alert could not be sent', async () => {
    health = { ...WELL, oldestJob: new Date(START.getTime() - 20 * MINUTE) };
    sendFails = true;
    await expect(pass()).rejects.toThrow('telegram is down');
    sendFails = false;
    await later(5);
    expect(sent).toHaveLength(1);
  });
});
