import type { TurnEvent } from '@eara/core';
import { ANSWER } from '../../common/constants/limits.ts';
import { HANDED_OVER, ONE_SEC, SORRY } from '../../common/constants/phrases.ts';
import { sameWords, wordCount } from '../../common/text.ts';
import { isSmallTalk } from '../hearing/small-talk.ts';
import { withoutName } from '../hearing/wake-word.ts';
import type { Answer, AnswerDeps, Found, Search } from '../types/answer.ts';
import { createPlayback } from './playback.ts';
import { createSearch } from './search.ts';
import type { Stopwatch } from './timing.ts';
import { createStopwatch } from './timing.ts';

// One answer at a time, as fast as a person would. It is prepared on the early end of
// turn, and heard only once the turn is surely over.

export type AnswerFlow = ReturnType<typeof createAnswerFlow>;

export function createAnswerFlow(deps: AnswerDeps) {
  const memory = createSearch(deps.search);
  const playback = createPlayback({ ...deps, onSound: () => current?.watch.sound() });
  let current: Answer | null = null;
  let timesSlow = 0;
  let timesHandedOver = 0;

  function start(turn: string, asker: string, watch: Stopwatch, roomReady?: Promise<void>) {
    const question = withoutName(turn);
    if (wordCount(question) < ANSWER.minWords) return;
    cancel();
    const answer: Answer = {
      abort: new AbortController(),
      turn,
      asker,
      fromMemory: !isSmallTalk(question),
      finished: false,
      saidOneSec: false,
      tell: null,
      watch,
    };
    current = answer;
    playback.start(watch.askedAt() !== null);
    run(answer, question, roomReady).catch((error: unknown) => {
      if (current !== answer) return;
      answer.finished = true;
      answer.watch.failed();
      deps.onFailed('answer', error);
      playback.burst('answer');
      playback.say(SORRY);
    });
  }

  async function run(answer: Answer, question: string, roomReady?: Promise<void>) {
    if (roomReady !== undefined) await roomReady.catch(() => {});
    if (current !== answer) return;
    const found = await lookUp(memory.search(question), answer);
    if (current !== answer) return;
    answer.watch.found(answer.fromMemory ? found.text !== '' : null);

    let started = false;
    const { text, handOver } = await deps.answerer.stream(
      { question, found: found.text, ...deps.context(answer.asker) },
      (piece) => {
        if (current !== answer) return;
        if (!started) playback.burst('answer');
        started = true;
        answer.watch.words();
        playback.say(piece);
      },
      answer.abort.signal,
    );
    if (current !== answer) return;
    answer.finished = true;
    answer.watch.written();
    if (handOver !== null && !started && !answer.saidOneSec) {
      playback.burst('answer');
      playback.say(HANDED_OVER[timesHandedOver % HANDED_OVER.length] ?? HANDED_OVER[0]);
      timesHandedOver += 1;
    }
    const tell = () =>
      handOver === null
        ? deps.onAnswered({ question, text, found })
        : deps.onHandedOver({ asker: answer.asker, question, topic: handOver.topic });
    if (playback.isHeld()) answer.tell = tell;
    else tell();
  }

  function answerNow(turn: string, asker: string) {
    const prepared = current !== null && playback.isHeld() && sameWords(current.turn, turn);
    if (!prepared) {
      start(turn, asker, createStopwatch(Date.now(), deps.onEnded));
      return;
    }
    current?.watch.asked();
    playback.release();
    current?.tell?.();
  }

  /** By the time the last word is said, most of the search is done. */
  function searchEarly(question: string) {
    if (wordCount(question) >= ANSWER.searchFromWords) memory.search(question);
  }

  async function lookUp(search: Search, answer: Answer): Promise<Found> {
    if (search.found !== null) return search.found;
    const inTime = await Promise.race([search.done, after(ANSWER.oneSecAfterMs)]);
    if (inTime !== null) return inTime;
    answer.saidOneSec = true;
    answer.watch.oneSec();
    playback.burst('filler');
    playback.say(ONE_SEC[timesSlow % ONE_SEC.length] ?? ONE_SEC[0]);
    timesSlow += 1;
    return search.done;
  }

  function cancel() {
    current?.watch.stopped();
    stop();
  }

  function stop() {
    if (current === null) return;
    current.abort.abort();
    current = null;
    playback.stop();
  }

  return {
    turn: (event: TurnEvent, text: string, asker: string) => {
      if (event === 'Update') searchEarly(withoutName(text));
      if (event === 'EagerEndOfTurn') start(text, asker, createStopwatch(null, deps.onEnded));
      if (event === 'TurnResumed') cancel();
      if (event !== 'EndOfTurn') return;
      answerNow(text, asker);
      deps.onAsked(withoutName(text));
    },

    speech: playback.receive,

    /** Someone joined who may not see what was found for the room before them. */
    startOver: (roomReady: Promise<void>) => {
      memory.forget();
      if (current === null || !current.fromMemory) return;
      const { turn, asker, finished, watch } = current;
      stop();
      // The same question, so the same stopwatch goes on.
      if (!finished) start(turn, asker, watch, roomReady);
    },

    /** Says something Eara wasn't just asked: what came of work in the background. */
    announce: (text: string) => {
      cancel();
      current = {
        abort: new AbortController(),
        turn: '',
        asker: '',
        fromMemory: true,
        finished: true,
        saidOneSec: false,
        tell: null,
        watch: createStopwatch(null, () => {}),
      };
      playback.start(true);
      playback.burst('answer');
      playback.say(text);
    },

    isAnswering: () => current !== null && !current.finished,

    /** Fewer people are listening, so there may be more to find. */
    forgetSearch: memory.forget,

    cancel,
  };
}

const after = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
