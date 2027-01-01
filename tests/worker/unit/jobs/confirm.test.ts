import type { PersonHere, TranscriptInput } from '@eara/core';
import { meetingTranscriptHandler } from '@worker/jobs/handlers/meeting.ts';
import { expect, it } from 'vitest';

const progress = { save: async () => {} };
const named = (name: string): PersonHere => ({ name, isInviter: false, isTwice: false });

it('remembers nothing as said or heard by a teammate whose name was turned away', async () => {
  const kept: TranscriptInput[] = [];
  const emailed: string[] = [];
  const line = (name: string) => ({
    participant: { name },
    words: [{ text: 'Hi.', start_timestamp: { relative: 0 }, end_timestamp: { relative: 1 } }],
  });
  const input = { botId: 'bot-1', title: 'Weekly', people: [named('lina haddad')] };
  const handler = meetingTranscriptHandler({
    recall: {
      transcript: async () => ({
        transcript: [line('Sara'), line('Lina Haddad')],
        participants: [],
      }),
    },
    write: {
      ingestTranscript: async (_scope: unknown, transcript: TranscriptInput) => {
        kept.push(transcript);
        return { episodes: 1, threadId: 't' };
      },
    },
    operations: { aboutMeeting: async () => [{ input, status: 'declined' }] },
    emails: {
      recap: async (_scope: unknown, { participants }: { participants: { name: string }[] }) => {
        emailed.push(...participants.map(({ name }) => name));
        return 1;
      },
    },
    jobs: { enqueue: async () => 'queued' },
    clock: { now: () => new Date() },
  } as unknown as Parameters<typeof meetingTranscriptHandler>[0]);
  await handler.run(
    {
      id: 'job-1',
      kind: 'meeting_transcript',
      state: {},
      payload: {
        botId: 'bot-1',
        scope: { workspaceId: 'w', personId: 'p' },
        title: 'Weekly',
        startedAt: '2026-12-08T10:00:00Z',
        seriesKey: null,
      },
    },
    progress,
  );
  const names = ['Sara', 'Lina Haddad (not confirmed)'];
  expect(kept[0]?.turns.map(({ speaker }) => speaker)).toEqual(names);
  expect(kept[0]?.attendees.map(({ name }) => name)).toEqual(names);
  expect(emailed).toEqual(names);
});
