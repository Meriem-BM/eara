import type { NewJob } from '@eara/core';
import { drafting, fakeFollowUps } from '@support/mocks/models.ts';
import { sequentialIds, testUuid } from '@support/mocks/runtime.ts';
import { followUpHandler } from '@worker/jobs/handlers/follow-up.ts';
import { meetingTranscriptHandler } from '@worker/jobs/handlers/meeting.ts';
import { expect, it } from 'vitest';

const scope = { workspaceId: testUuid(1), personId: testUuid(2) };
const threadId = testUuid(3);
const now = new Date('2026-12-08T10:00:00Z');
const clock = { now: () => now };
const progress = { save: async () => {} };

it('a call that is remembered gets a follow-up, even when its notes cannot be emailed', async () => {
  const queued: NewJob[] = [];
  const words = [{ text: 'Hi.', start_timestamp: { relative: 0 }, end_timestamp: { relative: 1 } }];
  const handler = meetingTranscriptHandler({
    recall: {
      transcript: async () => ({
        transcript: [{ participant: { name: 'Jonas Berg' }, words }],
        participants: [],
      }),
    },
    write: { ingestTranscript: async () => ({ episodes: 1, threadId }) },
    operations: { aboutMeeting: async () => [] },
    emails: {
      recap: async () => {
        throw new Error('the mail is down');
      },
    },
    jobs: { enqueue: async (job: NewJob) => void queued.push(job) },
    clock,
  } as unknown as Parameters<typeof meetingTranscriptHandler>[0]);
  const payload = {
    botId: 'bot-1',
    scope,
    title: 'Client call',
    startedAt: now.toISOString(),
    seriesKey: null,
  };
  const job = { id: 'job-1', kind: 'meeting_transcript' as const, state: {}, payload };
  await expect(handler.run(job, progress)).rejects.toThrow('the mail is down');
  expect(queued).toEqual([
    {
      kind: 'follow_up',
      dedupeKey: threadId,
      workspaceId: scope.workspaceId,
      payload: { scope, threadId },
    },
  ]);
});

/** The job for that call, and what was sent to whom. */
async function followUp(guests: string[]) {
  const sent: unknown[] = [];
  const startedAt = now;
  const handler = followUpHandler({
    assistants: { get: async () => ({ languages: ['en'] }) },
    read: {
      callsWithGuests: async () =>
        [
          { threadId, title: 'Client call', startedAt, guests, team: ['Sara'], askerSpoke: true },
        ].filter((call) => call.guests.length > 0),
      callTranscript: async () => ({
        lines: [{ speaker: 'Jonas Berg', text: 'March 3 works.' }],
        episodeIds: [testUuid(4)],
      }),
      member: async () => ({ displayName: 'Sara' }),
    },
    agentLog: {
      findRun: async () => null,
      startRun: async () => {},
      addSteps: async () => {},
      finishRun: async () => {},
    },
    followUps: fakeFollowUps([drafting('Hi Jonas, March 3 it is.')]).followUps,
    personal: { send: async (...message: unknown[]) => void sent.push(message) },
    clock,
    ids: sequentialIds(0x10),
  } as unknown as Parameters<typeof followUpHandler>[0]);
  const job = { id: 'job-2', kind: 'follow_up' as const, state: {}, payload: { scope, threadId } };
  await handler.run(job, progress);
  return sent;
}

it('sends the draft to whoever sent Eara, and to nobody else', async () => {
  expect(await followUp(['Jonas Berg'])).toEqual([
    [
      scope,
      expect.objectContaining({
        text: expect.stringContaining('Hi Jonas, March 3 it is.'),
        key: `follow_up:${threadId}`,
      }),
    ],
  ]);
});

it('sends nothing after a meeting of the team alone', async () => {
  expect(await followUp([])).toEqual([]);
});
