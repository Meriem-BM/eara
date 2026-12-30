import { inTurn, sameWords, wordCount } from '../common/text.ts';
import { isSmallTalk } from '../hearing/lines.ts';
import type { Answer, AnswerDeps, Search, SearchResult } from '../types/answer.ts';
import type { TurnEvent } from '../types/hearing.ts';
import { createPlayback } from './playback.ts';
import { createSearch } from './search.ts';
import { createStopwatch, type Stopwatch } from './timing.ts';

// One answer at a time, as fast as a person would. It is prepared on the early end of
// turn, and heard only once the turn is surely over.

export type AnswerFlow = ReturnType<typeof createAnswerFlow>;

export function createAnswerFlow<Found extends SearchResult>(deps: AnswerDeps<Found>) {
  const { limits, phrases } = deps;
  const { withoutName } = deps.name;
  const lookup = createSearch(deps.search);
  const playback = createPlayback({
    speech: deps.speech,
    output: deps.output,
    dropAfterStopMs: limits.dropAfterStopMs,
    onSound: () => current?.watch.sound(),
  });
  const oneSec = inTurn(phrases.oneSec);
  const handedOver = inTurn(phrases.handedOver);
  let current: Answer | null = null;

  function start(turn: string, asker: string, watch: Stopwatch, ready?: Promise<void>) {
    const question = withoutName(turn);
    if (wordCount(question) < limits.minWords) return;
    cancel();
    const answer: Answer = {
      abort: new AbortController(),
      turn,
      asker,
      usesSearch: !isSmallTalk(question),
      finished: false,
      saidOneSec: false,
      tell: null,
      watch,
      onEnd: null,
    };
    current = answer;
    playback.start(watch.askedAt() !== null);
    run(answer, question, ready).catch((error: unknown) => {
      if (current !== answer) return;
      answer.finished = true;
      answer.watch.failed();
      deps.onFailed?.(error);
      playback.burst('answer');
      playback.say(phrases.sorry);
      playback.whole();
    });
  }

  async function run(answer: Answer, question: string, ready?: Promise<void>) {
    if (ready !== undefined) await ready.catch(() => {});
    if (current !== answer) return;
    const found = await lookUp(lookup.search(question), answer);
    if (current !== answer) return;
    answer.watch.found(answer.usesSearch ? found !== null && found.text !== '' : null);

    let started = false;
    const { text, handOver } = await deps.answer(
      { question, found, asker: answer.asker },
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
      playback.say(handedOver());
    }
    playback.whole();
    const tell = () =>
      handOver === null
        ? deps.onAnswered?.({ question, text, found })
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
    if (wordCount(question) >= limits.searchFromWords) lookup.search(question);
  }

  async function lookUp(search: Search<Found>, answer: Answer): Promise<Found | null> {
    if (search.found !== undefined) return search.found;
    const inTime = await Promise.race([search.done, after(limits.oneSecAfterMs)]);
    if (inTime !== TOO_SLOW) return inTime;
    answer.saidOneSec = true;
    answer.watch.oneSec();
    playback.burst('filler');
    playback.say(oneSec());
    return search.done;
  }

  function cancel() {
    current?.watch.stopped();
    stop();
  }

  function stop() {
    if (current === null) return;
    const { abort, onEnd } = current;
    abort.abort();
    current = null;
    playback.stop();
    onEnd?.(false);
  }

  return {
    turn: (event: TurnEvent, text: string, asker: string) => {
      if (event === 'Update') searchEarly(withoutName(text));
      if (event === 'EagerEndOfTurn') start(text, asker, createStopwatch(null, deps.onEnded));
      if (event === 'TurnResumed') cancel();
      if (event !== 'EndOfTurn') return;
      answerNow(text, asker);
      deps.onAsked?.(withoutName(text));
    },

    speech: playback.receive,

    /** Someone came who may not hear what was found for the people before them. */
    startOver: (ready: Promise<void>) => {
      lookup.forget();
      if (current === null || !current.usesSearch) return;
      const { turn, asker, finished, watch } = current;
      stop();
      // The same question, so the same stopwatch goes on.
      if (!finished) start(turn, asker, watch, ready);
    },

    /** Says something it wasn't just asked: what came of work in the background. */
    announce: (text: string, onEnd: Answer['onEnd'] = null) => {
      cancel();
      current = {
        abort: new AbortController(),
        turn: '',
        asker: '',
        usesSearch: true,
        finished: true,
        saidOneSec: false,
        tell: null,
        watch: createStopwatch(null, () => {}),
        onEnd,
      };
      playback.start(true);
      playback.burst('answer');
      playback.say(text);
      playback.whole();
    },

    spoken: playback.spoken,

    /** People heard it all, so there is nothing left to stop. */
    played: (mark: number) => {
      if (!playback.played(mark) || current === null) return;
      const { onEnd } = current;
      current = null;
      onEnd?.(true);
    },

    /**
     * The line dropped. What it says by itself is said again later. An answer goes on with the sound
     * that is left.
     */
    lost: () => {
      if (current !== null && current.onEnd !== null) cancel();
    },

    heldBack: playback.heldBack,

    /** Written, but no sound came or went since: it got lost on the way. */
    giveUpIfSilent: (quietSince: number) => {
      if (current === null || !current.finished || !playback.isUnderWay()) return;
      if (playback.isHeldBack()) return;
      const since = Math.max(quietSince, playback.movedAt());
      if (Date.now() - since >= limits.soundWithinMs) cancel();
    },

    /** Being written, or on its way to people's ears. */
    isBusy: () => current !== null && (!current.finished || playback.isUnderWay()),

    /** Fewer people are listening, so there may be more to find. */
    forgetSearch: lookup.forget,

    cancel,
  };
}

const TOO_SLOW = Symbol('too slow');

const after = (ms: number) =>
  new Promise<typeof TOO_SLOW>((resolve) => setTimeout(() => resolve(TOO_SLOW), ms));
