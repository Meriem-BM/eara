import type { MemoryReader } from '@eara/memory';
import { openMeeting } from '@voice-app/session/meeting.ts';
import { afterEach, expect, it, vi } from 'vitest';

const quiet = { send: () => {}, setKeyterms: () => {}, close: () => {} };
const silent = { say: () => {}, flush: () => {}, clear: () => {}, close: () => {} };

const session = {
  workspaceId: '00000000-0000-4000-8000-000000000001',
  joinerId: '00000000-0000-4000-8000-000000000002',
  title: 'Fernway weekly',
  seriesKey: null,
  expiresAt: 0,
};
const deps = {
  session,
  botName: 'Eara',
  reader: {} as MemoryReader,
  addressChecker: { version: 'a', check: async () => false },
  voiceAnswerer: { version: 'v', stream: async () => ({ text: '', handOver: null }) },
  askWhoIsThere: async () => true,
  askAgent: async () => Promise.reject(new Error('not asked here')),
  transcriber: { open: () => quiet },
  speaker: { open: () => silent },
  sendChat: async () => {},
  leave: async () => {},
  timeIsUp: async () => false,
  log: () => {},
};
afterEach(() => vi.useRealTimers());

it('says why and leaves once the company has no meeting time left today', async () => {
  vi.useFakeTimers();
  const done: string[] = [];
  let timeIsUp = false;
  const meeting = openMeeting({
    ...deps,
    timeIsUp: async () => timeIsUp,
    sendChat: async (botId, message) => void done.push(`${botId}: ${message}`),
    leave: async (botId) => void done.push(`${botId} left`),
  });
  meeting.recall({ event: 'x', data: { data: {}, bot: { id: 'bot-1' } } });
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(done).toEqual([]);
  timeIsUp = true;
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(done).toEqual([expect.stringMatching(/^bot-1: .*midnight UTC/), 'bot-1 left']);
  meeting.close();
});

it('keeps the meeting going, with memory off, when the room cannot be looked up', async () => {
  const logged: string[] = [];
  const failing: Pick<MemoryReader, 'matchParticipants'> = {
    matchParticipants: () => Promise.reject(new Error('database down')),
  };
  const meeting = openMeeting({
    ...deps,
    reader: failing as MemoryReader,
    log: (event) => logged.push(event),
  });
  meeting.recallConnected(new Date('2026-12-12T10:00:00Z'));
  const join = (id: number, name: string) =>
    meeting.recall({
      event: 'participant_events.join',
      data: {
        data: {
          participant: { id, name, email: null },
          timestamp: { absolute: '2026-12-12T10:00:00Z', relative: 0 },
        },
      },
    });
  join(7, 'Sara');
  await new Promise((resolve) => setTimeout(resolve, 10));
  meeting.close();
  expect(logged).toContain('room lookup failed');
});
