import type { AddressCheckInput, Turn } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { openMeeting } from '@voice-app/session/meeting.ts';
import { expect, it } from 'vitest';

it('answers a line the name was misheard in, joined with the name said just before it', async () => {
  const checked: AddressCheckInput[] = [];
  const questions: string[] = [];
  let hear: (turn: Turn) => void = () => {};
  const meeting = openMeeting({
    session: {
      workspaceId: '00000000-0000-4000-8000-000000000001',
      joinerId: '00000000-0000-4000-8000-000000000002',
      title: 'Fernway weekly',
      seriesKey: null,
      expiresAt: 0,
    },
    botName: 'Eara',
    reader: {} as MemoryReader,
    addressChecker: {
      version: 'a',
      check: async (input) => {
        checked.push(input);
        return input.line.startsWith('Dira');
      },
    },
    voiceAnswerer: {
      version: 'v',
      stream: async ({ question }) => {
        questions.push(question);
        return { text: 'Sara.', handOver: null };
      },
    },
    askWhoIsThere: async () => true,
    askAgent: async () => Promise.reject(new Error('not asked here')),
    transcriber: {
      open: (_keyterms, onTurn) => {
        hear = onTurn;
        return { send: () => {}, setKeyterms: () => {}, close: () => {} };
      },
    },
    speaker: { open: () => ({ say: () => {}, flush: () => {}, clear: () => {}, close: () => {} }) },
    sendChat: async () => {},
    leave: async () => {},
    timeIsUp: async () => false,
    log: () => {},
  });
  const say = async (transcript: string) => {
    hear({ event: 'EndOfTurn', transcript });
    await new Promise((resolve) => setTimeout(resolve, 10));
  };

  await say('We should ship on Monday.');
  await say('Dira.');
  await say('Who owns the pricing page?');
  meeting.close();

  expect(checked).toEqual([
    { recent: [], line: 'We should ship on Monday.' },
    {
      recent: ['We should ship on Monday.', 'Dira.'],
      line: 'Dira. Who owns the pricing page?',
    },
  ]);
  expect(questions).toEqual(['Dira. Who owns the pricing page?']);
});
