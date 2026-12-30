import type {
  AgentLog,
  Clock,
  FollowUpChooser,
  FollowUpWriter,
  GuestCall,
  Scope,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { Wording } from '../../wording/wording.ts';

export interface FollowUpModels {
  writer: FollowUpWriter;
  chooser: FollowUpChooser;
}

export interface FollowUpDeps {
  reader: Pick<MemoryReader, 'callTranscript'>;
  log: Pick<AgentLog, 'lastAnswerUsing'>;
  clock: Clock;
  followUps: FollowUpModels;
}

/** Who sends the follow-up, and to which call. */
export interface FollowUpRequest {
  scope: Scope;
  sender: string;
  call: GuestCall;
  /** What the sender wrote to ask for it. Empty when nobody asked. */
  askerWords: readonly string[];
  wording: Wording['followUp'];
  onCost?: (costUsd: number) => void;
}

export interface FollowUp {
  /** The draft, or why there is none, in the words the sender reads. */
  text: string;
  /** What it was read from, so forgetting the call forgets the draft too. */
  episodeIds: readonly string[];
}
