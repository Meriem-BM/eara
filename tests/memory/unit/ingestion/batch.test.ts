import { conversationBatch, transcriptBatch } from '@memory/ingestion/batch.ts';
import { chat, meeting } from '@support/fixtures/conversations.ts';
import { LINA, SARA } from '@support/fixtures/people.ts';
import { describe, expect, it } from 'vitest';

const sara = { name: 'Sara Lindqvist', telegram: '1001' };
const lina = { name: 'Lina Haddad', telegram: '1002' };

describe('conversationBatch', () => {
  it('counts each message from the earliest one, sorted by time', () => {
    const batch = conversationBatch(
      chat(
        'chat-1',
        [sara],
        [
          [sara, 'second', 5],
          [sara, 'first', 0],
        ],
      ),
    );
    expect(batch.base).toEqual(new Date('2026-12-01T09:00:00Z'));
    expect(batch.turns.map((turn) => [turn.text, turn.startMs, turn.messageId])).toEqual([
      ['first', 0, 'chat-1:2'],
      ['second', 300_000, 'chat-1:1'],
    ]);
  });

  it('resolves senders by handle only, and keeps the audience to the people listed', () => {
    const batch = conversationBatch(chat('chat-1', [sara], [[lina, 'forwarded', 0]]));
    expect(batch.participants.map((p) => [p.name, p.matchByName])).toEqual([
      ['Sara Lindqvist', false],
      ['Lina Haddad', false],
    ]);
    expect(batch.audience).toEqual(['sara lindqvist']);
  });
});

describe('conversationBatch with people of the same name', () => {
  it('keeps two senders apart when their handles differ', () => {
    const alex = { name: 'Alex', telegram: '2001' };
    const otherAlex = { name: 'Alex', telegram: '2002' };
    const batch = conversationBatch(
      chat(
        'group-1',
        [alex, otherAlex],
        [
          [alex, 'I take the venue.', 0],
          [otherAlex, 'I take the catering.', 1],
        ],
      ),
    );
    expect(batch.participants.map((p) => [p.name, p.handles[0]?.value])).toEqual([
      ['Alex', '2001'],
      ['Alex (2)', '2002'],
    ]);
    expect(batch.turns.map((turn) => turn.speaker)).toEqual(['Alex', 'Alex (2)']);
    expect(batch.audience).toEqual(['alex', 'alex (2)']);
  });

  it('treats the same handle under two spellings as one person', () => {
    const batch = conversationBatch(
      chat('chat-1', [sara], [[{ name: 'sara  lindqvist', telegram: '1001' }, 'note', 0]]),
    );
    expect(batch.participants.map((p) => p.name)).toEqual(['Sara Lindqvist']);
    expect(batch.turns[0]?.speaker).toBe('Sara Lindqvist');
  });
});

describe('transcriptBatch', () => {
  it('keeps two people invited under one name apart, and guesses nothing about who spoke', () => {
    const alexes = ['a@x.test', 'b@x.test'].map((email) => ({ name: 'Alex', email }));
    const { participants } = transcriptBatch(meeting('m', alexes, [['Alex', 'I take the venue.']]));
    expect(participants.map((p) => [p.name, p.handles[0]?.value])).toEqual([
      ['Alex (1)', 'a@x.test'],
      ['Alex (2)', 'b@x.test'],
      ['Alex', undefined],
    ]);
    expect(participants.some(({ matchByName }) => matchByName)).toBe(false);
  });

  it('keeps a meeting as it is: turns from the start, everyone in the audience', () => {
    const batch = transcriptBatch(
      meeting(
        'weekly',
        [SARA, LINA],
        [
          ['Sara Lindqvist', 'We launch on December 1.'],
          ['Lina Haddad', 'Agreed.'],
        ],
      ),
    );
    expect(batch.base).toEqual(new Date('2026-11-12T13:00:00Z'));
    expect(batch.turns.map((turn) => turn.startMs)).toEqual([0, 10_000]);
    expect(batch.audience).toBe('everyone');
    expect(batch.participants[0]).toEqual({
      name: 'Sara Lindqvist',
      handles: [{ kind: 'email', value: 'sara@fernway.test' }],
      matchByName: true,
    });
  });
});
