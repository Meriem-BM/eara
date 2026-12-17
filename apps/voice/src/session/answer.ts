import type { CitationSource, TurnEvent, VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import { isSmallTalk } from './small-talk.ts';

// One answer at a time, as fast as a person would. Memory is searched and the answer
// started on the early end of turn; it is heard only once the turn is surely over, and
// the search is reused when the final question is the same. Measured on real calls:
// see the meeting voice design.

export interface Found {
  /** What memory has on the question, as text for the model; empty when nothing fits. */
  text: string;
  /** Posted in the meeting chat after the answer. */
  source: CitationSource | null;
}

export interface AnswerDeps {
  search(question: string): Promise<Found>;
  answerer: VoiceAnswerer;
  /** The text-to-speech stream. */
  voice: { say(text: string): void; flush(): void; clear(): void };
  /** Eara's page in the meeting: plays the audio. */
  page: {
    audio(pcm: Uint8Array): void;
    /** A new piece of speech starts: the page may play it (after a stop it drops audio). */
    burst(label: 'filler' | 'answer'): void;
    stop(): void;
  };
  context(): Pick<VoiceAnswerInput, 'recent' | 'names'>;
  onAnswered(answer: { question: string; text: string; found: Found }): void;
  /** A search or an answer failed (a model timed out): logged, never fatal to the meeting. */
  onFailed(step: 'answer', error: unknown): void;
}

/** Small talk: nothing to look up, so nothing to wait for. */
const NOTHING_TO_LOOK_UP: Search = {
  question: '',
  found: { text: '', source: null },
  done: Promise.resolve({ text: '', source: null }),
};

const SORRY = "Sorry, I couldn't pull that up just now. Mind asking again?";

/** Taken in turn: the same line before every slow answer sounds like a machine. */
const FILLERS = ['One sec, let me check.', 'Hmm, let me look.', 'Let me pull that up.'];
/**
 * Past this, Eara says "one sec". Searches take 0.7–1.6 s on live calls, chat included:
 * a filler before each sounded like Eara checking things nobody asked it to check, so
 * only a wait people would notice gets one.
 */
const FILLER_AFTER_MS = 1_500;
/** Audio already on its way when Eara stops; the next answer can't speak sooner. */
const DROP_AFTER_STOP_MS = 400;

interface Search {
  question: string;
  found: Found | null;
  done: Promise<Found>;
}
interface Generation {
  abort: AbortController;
  question: string;
  released: boolean;
  held: Uint8Array[];
}

export function createAnswerFlow(deps: AnswerDeps) {
  /** The latest search: reused when the turn ends with the question it was started for. */
  let latest: Search | null = null;
  let fillers = 0;
  let current: Generation | null = null;
  let dropping = false;

  const search = (question: string): Search => {
    const entry: Search = { question, found: null, done: deps.search(question) };
    entry.done.then(
      (found) => {
        entry.found = found;
      },
      () => {},
    );
    latest = entry;
    return entry;
  };

  const speak = (label: 'filler' | 'answer', text: string) => {
    deps.page.burst(label);
    deps.voice.say(text);
    deps.voice.flush();
  };

  function cancel() {
    if (current === null) return;
    current.abort.abort();
    current = null;
    deps.voice.clear();
    deps.page.stop();
    dropping = true;
    setTimeout(() => {
      dropping = false;
    }, DROP_AFTER_STOP_MS);
  }

  function release(generation: Generation) {
    generation.released = true;
    for (const pcm of generation.held) deps.page.audio(pcm);
    generation.held = [];
  }

  function start(text: string, released: boolean) {
    const question = withoutName(text);
    // "Eara," and a pause is not a question yet: wait for the rest.
    if (question.split(/\s+/).filter(Boolean).length < 2) return;
    cancel();
    const generation: Generation = {
      abort: new AbortController(),
      question: text,
      released,
      held: [],
    };
    current = generation;
    const lookup = isSmallTalk(question)
      ? NOTHING_TO_LOOK_UP
      : latest !== null && same(latest.question, question)
        ? latest
        : search(question);
    run(generation, question, lookup).catch((error: unknown) => {
      if (generation.abort.signal.aborted || current !== generation) return;
      // Asked and then silence would be worse: say so, and the person can ask again.
      deps.onFailed('answer', error);
      speak('answer', SORRY);
      current = null;
    });
  }

  async function run(generation: Generation, question: string, lookup: Search) {
    let found =
      lookup.found ??
      (await Promise.race([
        lookup.done,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), FILLER_AFTER_MS)),
      ]));
    if (found === null) {
      // Still searching when the question is over: say so at once, as a person would.
      speak('filler', FILLERS[fillers++ % FILLERS.length] ?? 'One sec.');
      found = await lookup.done;
    }
    if (current !== generation) return;
    let first = true;
    const { text } = await deps.answerer.stream(
      { question, found: found.text, ...deps.context() },
      (piece) => {
        if (current !== generation) return;
        if (first) deps.page.burst('answer');
        first = false;
        deps.voice.say(piece);
        deps.voice.flush();
      },
      generation.abort.signal,
    );
    if (current === generation) deps.onAnswered({ question, text, found });
  }

  return {
    /** A turn from the person Eara is talking with. */
    turn: (event: TurnEvent, text: string) => {
      if (event === 'EagerEndOfTurn') start(text, false);
      else if (event === 'TurnResumed') cancel();
      else if (event === 'EndOfTurn') {
        if (current !== null && !current.released && same(current.question, text)) {
          release(current);
        } else start(text, true);
      }
    },

    /** Audio from text to speech: heard only once its turn is over, never after a stop. */
    speech: (pcm: Uint8Array) => {
      if (dropping || current === null) return;
      if (current.released) deps.page.audio(pcm);
      else current.held.push(pcm);
    },

    /** Talked over, dismissed, or the floor closed. */
    cancel,
  };
}

/** The question without the leading name ("Eara, who owns it?" → "who owns it?"). */
const withoutName = (text: string) =>
  text.replace(/^((?:hey|hi|ok|okay)[,\s]+)?eara[,.!?]?\s*/i, '').trim();

const same = (a: string, b: string) =>
  a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
