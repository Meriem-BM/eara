import type { CallLine } from '../../../contracts/meeting.ts';

// After a call with someone from outside: one model writes the follow-up, and another reads it as
// the person who will receive it.

/** All either model knows. Nothing from any other meeting is ever added. */
export interface FinishedCall {
  title: string;
  startedAt: Date;
  guests: readonly string[];
  team: readonly string[];
  lines: readonly CallLine[];
}

export interface FollowUpInput {
  call: FinishedCall;
  /** Whoever will send it. */
  sender: string;
  /** What the sender wrote when they asked for it. Empty when nobody did. */
  askerWords: readonly string[];
  /** What Eara last gave them for this call. */
  previous: string | null;
  /** What was wrong with the drafts just written. */
  problems: readonly string[];
}

export interface FollowUpDraft {
  text: string;
  /** Each promise the draft makes, with the exact words from the call that made it. */
  promises: readonly { words: string; quote: string }[];
}

export interface FollowUpPlan {
  /** False when the best follow-up is none. */
  worthSending: boolean;
  /** Why, in a sentence for the sender. */
  reason: string;
  drafts: readonly FollowUpDraft[];
}

export interface FollowUpWriter {
  readonly version: string;
  write(input: FollowUpInput, onCost?: (costUsd: number) => void): Promise<FollowUpPlan>;
}

export interface FollowUpChoiceInput {
  call: FinishedCall;
  sender: string;
  askerWords: readonly string[];
  drafts: readonly string[];
}

export interface FollowUpChoice {
  /** The position of the draft to send, or null when none is good enough. */
  best: number | null;
  /** What only the sender can add: to the draft picked, or to have one worth sending. */
  missing: string | null;
}

export interface FollowUpChooser {
  readonly version: string;
  choose(input: FollowUpChoiceInput, onCost?: (costUsd: number) => void): Promise<FollowUpChoice>;
}
