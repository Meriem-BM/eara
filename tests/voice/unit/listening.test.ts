import { DEFAULT_LIMITS } from '@voice/common/limits.ts';
import { createNameMatcher } from '@voice/hearing/name.ts';
import { createListening } from '@voice/listening.ts';
import type { Listeners, TurnEvent } from '@voice/types/hearing.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUESTION = 'Eara, who owns billing?';

function setUp(check: () => Promise<boolean> = async () => false) {
  const answered: string[] = [];
  const listeners: Listeners = {
    kind: 'group',
    assistant: { name: 'Eara', soundsLike: /^(ei|e|i)ra$/ },
    names: new Set(['Sara', 'Omar']),
    check,
  };
  const conversation = createListening({
    listeners,
    name: createNameMatcher(listeners),
    answer: {
      turn: (_event: TurnEvent, text: string) => void answered.push(text),
      cancel: () => void answered.push('<cancel>'),
      isBusy: () => false,
      giveUpIfSilent: () => {},
    },
    background: {
      awaits: () => null,
      reply: () => false,
      neverMind: () => false,
      takeBack: () => false,
      dropWhatIsSaid: () => {},
      onlyShow: () => {},
    },
    limits: DEFAULT_LIMITS,
    log: () => {},
  });
  const say = (speakerId: string, transcript: string) => {
    conversation.speech(speakerId, true);
    conversation.turn({ event: 'EndOfTurn', transcript });
    conversation.speech(speakerId, false);
  };
  /** The transcriber goes on reporting, four times a second, while nobody speaks. */
  const silence = (ms: number) => {
    for (let at = 0; at < ms; at += 250) {
      conversation.turn({ event: 'Update', transcript: '' });
      vi.advanceTimersByTime(250);
    }
  };
  return { conversation, say, silence, answered };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('listening to a group', () => {
  it('stops for the person who asked and keeps listening to them', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback('started');
    conversation.talkedOver(600);
    conversation.turn({ event: 'Update', transcript: 'And the' });
    conversation.playback('ended');
    say('sara', 'And the onboarding emails?');
    expect(answered).toEqual([QUESTION, '<cancel>', 'And the onboarding emails?']);
  });

  it('hears a silence, though the transcriber goes on reporting', () => {
    const { conversation, say, silence } = setUp();
    say('sara', QUESTION);
    silence(2_000);
    expect(conversation.isQuiet()).toBe(true);
  });

  it('stops listening to whoever asked once they are silent for a while', () => {
    const { say, silence, answered } = setUp();
    say('sara', QUESTION);
    silence(9_000);
    say('sara', 'Two out of three passed.');
    expect(answered.filter((text) => text !== '<cancel>')).toEqual([QUESTION]);
  });

  it('stops when anyone says so, without taking it for a question', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback('started');
    say('omar', 'Wait, wait.');
    conversation.playback('ended');
    expect(answered).toEqual([QUESTION, '<cancel>']);
  });

  it('goes on through a noise or an "mm-hm", and stops for words', () => {
    const { conversation, say, answered } = setUp();
    say('sara', QUESTION);
    conversation.playback('started');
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
    conversation.playback('started');
    conversation.speech('omar', true);
    conversation.talkedOver(600);
    say('omar', 'Oh right, I remember.');
    conversation.playback('ended');
    say('sara', 'And when is it due?');
    expect(answered).toEqual([QUESTION, '<cancel>', 'And when is it due?']);
  });

  it('answers a question whose name came just after it, as a line of its own', () => {
    const { say, answered } = setUp();
    say('sara', 'What terms did we agree with Fernway');
    say('sara', 'Eira.');
    expect(answered).toEqual(['What terms did we agree with Fernway']);
  });

  it('takes both halves of a question that went on before Eara was heard', () => {
    const { conversation, say, answered } = setUp();
    say('sara', 'Eara, what did we agree on with');
    conversation.speech('sara', true);
    conversation.turn({ event: 'StartOfTurn', transcript: 'with Fernway' });
    say('sara', 'with Fernway about payments?');
    conversation.playback('started');
    conversation.playback('ended');
    say('sara', 'And the launch?');
    expect(answered.slice(1)).toEqual([
      '<cancel>',
      'Eara, what did we agree on with with Fernway',
      'Eara, what did we agree on with with Fernway about payments?',
      'And the launch?',
    ]);
  });

  it("never joins one person's question to another's", () => {
    const { say, answered } = setUp();
    say('sara', QUESTION);
    say('omar', 'Eara, when do we launch?');
    expect(answered.at(-1)).toBe('Eara, when do we launch?');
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
