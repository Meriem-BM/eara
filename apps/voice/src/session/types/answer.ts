import type { CitationSource, VoiceAnswerer, VoiceAnswerInput } from '@eara/core';
import type { Stopwatch } from '../answer/timing.ts';
import type { HandedOver } from './background.ts';
import type { AnswerTiming } from './timing.ts';

export interface AnswerDeps extends PlaybackDeps {
  search(question: string): Promise<Found>;
  answerer: VoiceAnswerer;
  context(asker: string): Pick<VoiceAnswerInput, 'recent' | 'names' | 'canHandOver'>;
  /** It takes longer than an answer, and the meeting shouldn't wait. */
  onHandedOver(request: HandedOver): void;
  /** A question Eara was surely asked, answered or not: the next one may lean on it. */
  onAsked(question: string): void;
  onAnswered(answer: { question: string; text: string; found: Found }): void;
  onFailed(step: 'answer', error: unknown): void;
  /** Every question that was asked, however its answer ended. */
  onEnded(timing: AnswerTiming): void;
}

export interface Answer {
  abort: AbortController;
  turn: string;
  /** Their id in the call. */
  asker: string;
  fromMemory: boolean;
  finished: boolean;
  saidOneSec: boolean;
  /** Tells the meeting about an answer that is written but not heard yet. */
  tell: (() => void) | null;
  watch: Stopwatch;
}

export interface PlaybackDeps {
  voice: { say(text: string): void; flush(): void; clear(): void };
  page: {
    audio(pcm: Uint8Array): void;
    /** A new piece of speech starts: the page may play it (after a stop it drops audio). */
    burst(label: 'filler' | 'answer'): void;
    stop(): void;
  };
}

export interface Found {
  text: string;
  source: CitationSource | null;
  /** Why memory wasn't used: a guest is here, or we can't tell who is. */
  memoryOff?: 'guest' | 'unsure';
}

export interface Search {
  question: string;
  found: Found | null;
  done: Promise<Found>;
}
