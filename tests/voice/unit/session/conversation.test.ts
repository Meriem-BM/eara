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
    conversation.playback(false);
    say('sara', 'And the onboarding emails?');
    expect(answered).toEqual([QUESTION, '<cancel>', 'And the onboarding emails?']);
  });

  it('steps back when someone else talks over it', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback(true);
    conversation.speech('omar', true);
    conversation.talkedOver(600);
    conversation.playback(false);
    say('sara', 'Let us move on to hiring.');
    expect(answered.filter((line) => line !== '<cancel>')).toEqual([QUESTION]);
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
