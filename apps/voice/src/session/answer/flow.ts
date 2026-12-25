import type { TurnEvent, VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { ANSWER } from '../../common/constants/limits.ts';
import { ONE_SEC, SORRY } from '../../common/constants/phrases.ts';
import { sameWords, wordCount } from '../../common/text.ts';
import { withoutName } from '../hearing/name.ts';
import { isSmallTalk } from '../hearing/small-talk.ts';
import { createPlayback, type PlaybackDeps } from './playback.ts';
import { createSearch, type Found, type Search } from './search.ts';

// One answer at a time, as fast as a person would. It is prepared on the early end of
// turn, and heard only once the turn is surely over.

export interface AnswerDeps extends PlaybackDeps {
  search(question: string): Promise<Found>;
  answerer: VoiceAnswerer;
  context(): Pick<VoiceAnswerInput, 'recent' | 'names'>;
  onAnswered(answer: { question: string; text: string; found: Found }): void;
  onFailed(step: 'answer', error: unknown): void;
}

interface Answer {
  abort: AbortController;
  turn: string;
  fromMemory: boolean;
  finished: boolean;
}

export type AnswerFlow = ReturnType<typeof createAnswerFlow>;

export function createAnswerFlow(deps: AnswerDeps) {
  const memory = createSearch(deps.search);
  const playback = createPlayback(deps);
  let current: Answer | null = null;
  let timesSlow = 0;

  function start(turn: string, heard: boolean, roomReady?: Promise<void>) {
    const question = withoutName(turn);
    if (wordCount(question) < ANSWER.minWords) return;
    cancel();
    const answer: Answer = {
      abort: new AbortController(),
      turn,
      fromMemory: !isSmallTalk(question),
      finished: false,
    };
    current = answer;
    playback.start(heard);
    run(answer, question, roomReady).catch((error: unknown) => {
      if (current !== answer) return;
      answer.finished = true;
      deps.onFailed('answer', error);
      playback.burst('answer');
      playback.say(SORRY);
    });
  }

  async function run(answer: Answer, question: string, roomReady?: Promise<void>) {
    if (roomReady !== undefined) await roomReady.catch(() => {});
    if (current !== answer) return;
    const found = await lookUp(memory.search(question));
    if (current !== answer) return;

    let started = false;
    const { text } = await deps.answerer.stream(
      { question, found: found.text, ...deps.context() },
      (piece) => {
        if (current !== answer) return;
        if (!started) playback.burst('answer');
        started = true;
        playback.say(piece);
      },
      answer.abort.signal,
    );
    if (current !== answer) return;
    answer.finished = true;
    deps.onAnswered({ question, text, found });
  }

  async function lookUp(search: Search): Promise<Found> {
    if (search.found !== null) return search.found;
    const inTime = await Promise.race([search.done, after(ANSWER.oneSecAfterMs)]);
    if (inTime !== null) return inTime;
    playback.burst('filler');
    playback.say(ONE_SEC[timesSlow % ONE_SEC.length] ?? ONE_SEC[0]);
    timesSlow += 1;
    return search.done;
  }

  function cancel() {
    if (current === null) return;
    current.abort.abort();
    current = null;
    playback.stop();
  }

  return {
    turn: (event: TurnEvent, text: string) => {
      if (event === 'EagerEndOfTurn') start(text, false);
      if (event === 'TurnResumed') cancel();
      if (event !== 'EndOfTurn') return;
      const prepared = current !== null && playback.isHeld() && sameWords(current.turn, text);
      if (prepared) playback.release();
      else start(text, true);
    },

    speech: playback.receive,

    /** Someone joined who may not see what was found for the room before them. */
    startOver: (roomReady: Promise<void>) => {
      memory.forget();
      if (current === null || !current.fromMemory) return;
      const { turn, finished } = current;
      const heard = !playback.isHeld();
      cancel();
      if (!finished) start(turn, heard, roomReady);
    },

    cancel,
  };
}

const after = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
