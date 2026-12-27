import type { TurnEvent } from '@eara/core';
import { createConversation } from '@voice/session/conversation.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUESTION = 'Eara, who owns billing?';

function setUp(check: () => Promise<boolean> = async () => false) {
  const answered: string[] = [];
  const conversation = createConversation({
    answer: {
      turn: (_event: TurnEvent, text: string) => void answered.push(text),
      cancel: () => void answered.push('<cancel>'),
    },
    addressChecker: { version: 'a', check },
    participantNames: new Set(['Sara', 'Omar']),
    log: () => {},
  });
  const say = (speakerId: string, transcript: string) => {
    conversation.speech(speakerId, true);
    conversation.turn({ event: 'EndOfTurn', transcript });
    conversation.speech(speakerId, false);
  };
  return { conversation, say, answered };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a conversation with Eara', () => {
  it('stops for the person who asked and keeps listening to them', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback(true);
    conversation.talkedOver(600);
    conversation.turn({ event: 'Update', transcript: 'And the' });
    conversation.playback(false);
    say('sara', 'And the onboarding emails?');
    expect(answered).toEqual([QUESTION, '<cancel>', 'And the onboarding emails?']);
  });

  it('stops when anyone says so, without taking it for a question', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback(true);
    say('omar', 'Wait, wait.');
    conversation.playback(false);
    expect(answered).toEqual([QUESTION, '<cancel>']);
  });

  it('goes on through a noise or an "mm-hm", and stops for words', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback(true);
    conversation.talkedOver(600);
    say('omar', 'Mm-hmm.');
    expect(answered).toEqual([QUESTION]);
    conversation.talkedOver(600);
    conversation.turn({ event: 'Update', transcript: 'Actually I think' });
    expect(answered).toEqual([QUESTION, '<cancel>']);
  });

  it('still listens to the person who asked after someone else talks over it', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback(true);
    conversation.speech('omar', true);
    conversation.talkedOver(600);
    say('omar', 'Oh right, I remember.');
    conversation.playback(false);
    say('sara', 'And when is it due?');
    expect(answered).toEqual([QUESTION, '<cancel>', 'And when is it due?']);
  });

  it('answers a question whose name came just after it, as a line of its own', () => {
    const { say, answered } = setUp();
    say('sara', 'What terms did we agree with Fernway');
    say('sara', 'Eira.');
    expect(answered).toEqual(['What terms did we agree with Fernway']);
  });

  it('waits for the question when only the name was called', () => {
    const { say, answered } = setUp();
    say('sara', 'I will finish it by Thursday.');
    say('sara', 'Eara?');
    expect(answered.filter((line) => line !== 'Eara?')).toEqual([]);
  });

  it('leaves a line said to a colleague by name to them', () => {
    const { say, answered } = setUp();
    say('sara', QUESTION);
    say('sara', 'Omar, does that work for you?');
    expect(answered).toEqual([QUESTION]);
  });

  it('ignores an address check that comes back once Eara is already answering', async () => {
    let finish: (addressed: boolean) => void = () => {};
    const { say, answered } = setUp(() => new Promise((resolve) => (finish = resolve)));
    say('omar', 'Dira, can you check the budget?');
    say('sara', QUESTION);
    finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(answered).toEqual([QUESTION]);
  });
});
