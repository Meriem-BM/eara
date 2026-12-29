import type { AgentReply, Scope } from '@eara/core';
import type { MeetingLog } from '../../common/types/log.ts';

/** What someone asked that takes longer than an answer. `asker` is their id in the call. */
export interface HandedOver {
  asker: string;
  question: string;
  topic: string;
}

export interface Work {
  scope: Scope;
  channelRef: string;
  question: string;
  signal: AbortSignal;
}

export interface BackgroundDeps {
  /** The agent, asked as that person, with only what everyone in the room may see. */
  run(work: Work): Promise<AgentReply>;
  /** Null for a guest, and while we can't tell who is here. */
  asker(id: string): { scope: Scope; firstName: string } | null;
  /** The start of every request's conversation. Changes when someone joins. */
  roomRef(): string;
  /** Nobody is talking, Eara included. */
  isQuiet(): boolean;
  /** Says it, then listens to that person for a moment. */
  say(text: string, to: string | null): void;
  post(text: string): void;
  log: MeetingLog;
}

export interface Task extends HandedOver {
  id: number;
  firstName: string;
  roomRef: string;
  channelRef: string;
  abort: AbortController;
  /** What Eara asked them, when this is what they answered. */
  answers: 'approval' | 'question' | null;
  /** It is only a note: if even that fails, there is nothing more to offer. */
  lastTry: boolean;
}

/** What Eara waits to hear from someone. */
export interface Awaited extends HandedOver {
  kind: 'approval' | 'question' | 'later';
  channelRef: string;
  at: number;
}

/** Something to say at the next pause. */
export interface Ready {
  text: string;
  sources: string | null;
  /** Null when it is for everyone. */
  to: string | null;
  since: number;
  awaited: Awaited | null;
  /** What to say instead once someone joined, who may not hear the rest. */
  forNewcomers: string | null;
}
