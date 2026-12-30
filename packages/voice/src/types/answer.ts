import type { AnswerTiming, Stopwatch } from '../answer/timing.ts';
import type { VoiceLimits } from '../common/limits.ts';
import type { VoicePhrases } from '../common/phrases.ts';
import type { NameMatcher } from '../hearing/name.ts';
import type { HandedOver } from './background.ts';

/** What was looked up. An empty text means nothing fits. The app may add its own fields. */
export interface SearchResult {
  text: string;
}

export interface AnswerRequest<Found extends SearchResult> {
  question: string;
  /** Null when there was nothing to look up, as for "thanks". */
  found: Found | null;
  /** Who asked, by the id the app gives their speech. */
  asker: string;
}

export interface SpokenReply {
  text: string;
  /** What it is about, in a few words, when it takes longer than an answer. */
  handOver: { topic: string } | null;
}

/** Writes the answer. Calls `onPiece` with each piece as soon as it can be spoken. */
export type Answerer<Found extends SearchResult> = (
  request: AnswerRequest<Found>,
  onPiece: (piece: string) => void,
  signal: AbortSignal,
) => Promise<SpokenReply>;

export interface Answered<Found extends SearchResult> {
  question: string;
  text: string;
  found: Found | null;
}

/** Turns words into sound. The sound comes back through `Conversation.audio`. */
interface TextToSpeech {
  /** Speaks it at once, without waiting for more. `Conversation.spoken` follows its last sound. */
  say(text: string): void;
  /** Stops at once: nothing said before this is spoken. */
  clear(): void;
}

/** Where people hear it: a page in a meeting, a phone line. */
export interface Output {
  audio(sound: Uint8Array): void;
  /**
   * Comes after the last sound of something it said. Call `Conversation.played` with the same id once
   * all sound before it was heard. That is how it knows that a question reached them.
   */
  mark(id: number): void;
  /** Stops at once, and drops what is still to be played, marks too. */
  stop(): void;
  /** A new piece of speech starts. */
  burst?(label: 'filler' | 'answer'): void;
  /** False while nobody can hear it, like after a lost connection. Always heard when left out. */
  isOn?(): boolean;
}

export interface PlaybackDeps {
  speech: TextToSpeech;
  output: Output;
}

export interface AnswerDeps<Found extends SearchResult> extends PlaybackDeps {
  search(question: string): Promise<Found>;
  answer: Answerer<Found>;
  name: NameMatcher;
  limits: VoiceLimits['answer'];
  phrases: Pick<VoicePhrases, 'sorry' | 'oneSec' | 'handedOver'>;
  /** It takes longer than an answer, and people shouldn't wait. */
  onHandedOver(request: HandedOver): void;
  /** A question it was surely asked, answered or not: the next one may lean on it. */
  onAsked?(question: string): void;
  onAnswered?(answer: Answered<Found>): void;
  onFailed?(error: unknown): void;
  /** Every question that was asked, however its answer ended. */
  onEnded?(timing: AnswerTiming): void;
}

export interface Answer {
  abort: AbortController;
  turn: string;
  asker: string;
  usesSearch: boolean;
  finished: boolean;
  saidOneSec: boolean;
  /** Tells the app about an answer that is written but not heard yet. */
  tell: (() => void) | null;
  watch: Stopwatch;
  /** Told once: true when it was heard to the end, false when it wasn't. */
  onEnd: ((heard: boolean) => void) | null;
}

export interface Search<Found extends SearchResult> {
  question: string;
  /** Undefined while it runs. */
  found: Found | null | undefined;
  done: Promise<Found | null>;
}
