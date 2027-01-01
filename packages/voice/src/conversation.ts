import { type AnswerFlow, createAnswerFlow } from './answer/flow.ts';
import { type Background, createBackground } from './background/tasks.ts';
import { DEFAULT_LIMITS, type VoiceLimits } from './common/limits.ts';
import { DEFAULT_PHRASES } from './common/phrases.ts';
import { createNameMatcher } from './hearing/name.ts';
import { createListening, type Listening } from './listening.ts';
import type { SearchResult } from './types/answer.ts';
import type { Worker } from './types/background.ts';
import type { Conversation, ConversationOptions, PlaybackEvent } from './types/conversation.ts';

// One live conversation. The app tells it what is heard and played, and it decides what is said, and
// when. Everything outside comes in as a function: speech to text, the model, the sound.

/** Nothing is ever handed over to it. */
const NO_WORKER: Worker = { run: async () => ({ kind: 'failed' }), nameOf: () => null };

export function createConversation<Found extends SearchResult>(
  options: ConversationOptions<Found>,
): Conversation {
  const { listeners, output, show, onSaid } = options;
  const log = options.log ?? (() => {});
  const phrases = { ...DEFAULT_PHRASES, ...options.phrases };
  const limits = limitsFor(options);
  const name = createNameMatcher(listeners);
  const isOn = () => output.isOn?.() ?? true;

  const answer: AnswerFlow = createAnswerFlow({
    ...options,
    name,
    phrases,
    limits: limits.answer,
    onHandedOver: (request) => {
      options.onHandedOver?.(request);
      listening.tookOn(background.handOver(request));
    },
  });

  const background: Background = createBackground({
    worker: options.worker ?? NO_WORKER,
    limits: limits.background,
    phrases,
    log,
    name,
    callName: listeners.kind === 'group' ? listeners.assistant.name : null,
    isHeard: isOn,
    // With nowhere to show it, it waits until it can be heard.
    isQuiet: () => listening.isQuiet() && (isOn() || show !== undefined),
    say,
    ...(show === undefined ? {} : { show: showAndTell(show) }),
  });

  const listening: Listening = createListening({
    listeners,
    name,
    answer,
    background,
    limits,
    log,
  });

  /** Out loud, or shown while nobody can hear it. */
  function say(text: string, to: string | null, onEnd?: (heard: boolean) => void) {
    onSaid?.(text);
    if (!isOn()) {
      void show?.(text);
      return;
    }
    answer.announce(text, (heard) => {
      if (heard && to !== null) listening.listenTo(to);
      onEnd?.(heard);
    });
  }

  function showAndTell(display: (text: string) => Promise<boolean>) {
    return (text: string) => {
      onSaid?.(text);
      return display(text);
    };
  }

  /** Without it, the search only finds less than it could. */
  function mayHearMore(ready: Promise<void>) {
    ready.then(answer.forgetSearch, () => {});
  }

  return {
    turn: listening.turn,
    speech: listening.speech,
    audio: answer.speech,
    playback: (event: PlaybackEvent) => {
      answer.heldBack(event === 'heldBack');
      // Nobody heard anything yet.
      if (event === 'heldBack') return;
      listening.playback(event);
      if (event === 'lost') answer.lost();
    },
    spoken: answer.spoken,
    played: answer.played,
    talkedOver: listening.talkedOver,

    listenersChanged: (ready = Promise.resolve()) => {
      answer.startOver(ready);
      background.startOver();
    },

    listenersUnknown: () => {
      answer.startOver(Promise.resolve());
      background.goQuiet();
    },

    left: (speakerId, ready = Promise.resolve()) => {
      listening.left(speakerId);
      mayHearMore(ready);
    },
    mayHearMore,

    close: () => {
      background.close();
      listening.close();
    },
  };
}

function limitsFor<Found extends SearchResult>({
  listeners,
  limits = {},
}: ConversationOptions<Found>): VoiceLimits {
  // Nobody has to say a name on a call, so one word can be all of it: "Tuesday."
  const minWords = listeners.kind === 'one-to-one' ? 1 : DEFAULT_LIMITS.answer.minWords;
  return {
    floor: { ...DEFAULT_LIMITS.floor, ...limits.floor },
    addressCheck: { ...DEFAULT_LIMITS.addressCheck, ...limits.addressCheck },
    answer: { ...DEFAULT_LIMITS.answer, minWords, ...limits.answer },
    background: { ...DEFAULT_LIMITS.background, ...limits.background },
  };
}
