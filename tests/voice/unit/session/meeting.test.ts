import type { MemoryReader } from '@eara/memory';
import { openMeeting } from '@voice/session/meeting.ts';
import { expect, it } from 'vitest';

const quiet = { send: () => {}, setKeyterms: () => {}, close: () => {} };
const silent = { say: () => {}, flush: () => {}, clear: () => {}, close: () => {} };

it('keeps the meeting going, with memory off, when the room cannot be looked up', async () => {
  const logged: string[] = [];
  const failing: Pick<MemoryReader, 'matchParticipants'> = {
    matchParticipants: () => Promise.reject(new Error('database down')),
  };
  const meeting = openMeeting({
    session: {
      workspaceId: '00000000-0000-4000-8000-000000000001',
      joinerId: '00000000-0000-4000-8000-000000000002',
      title: 'Fernway weekly',
      seriesKey: null,
      expiresAt: 0,
    },
    botName: 'Eara',
    reader: failing as MemoryReader,
    addressChecker: { version: 'a', check: async () => false },
    voiceAnswerer: { version: 'v', stream: async () => ({ text: '' }) },
    transcriber: { open: () => quiet },
    speaker: { open: () => silent },
    sendChat: async () => {},
    log: (event) => logged.push(event),
  });
  meeting.recall({
    event: 'participant_events.join',
    data: {
      data: {
        participant: { id: 7, name: 'Meriem', email: null },
        timestamp: { absolute: '2026-12-12T10:00:00Z' },
      },
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  meeting.close();
  expect(logged).toContain('room lookup failed');
});
