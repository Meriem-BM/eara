import type { VoiceLimits } from '../common/limits.ts';
import type { VoiceLog } from '../common/log.ts';
import type { VoicePhrases } from '../common/phrases.ts';
import type { NameMatcher } from '../hearing/name.ts';

/** What someone asked that takes longer than an answer. */
export interface HandedOver {
  asker: string;
  question: string;
  topic: string;
}

export interface Work extends HandedOver {
  /**
   * `new` is a request. `reply` answers what this thread last asked them: a yes, a no or a detail.
   * `later` is a yes to doing a request later, after it failed.
   */
  kind: 'new' | 'reply' | 'later';
  /** The same for a request and every reply to it. */
  thread: number;
  signal: AbortSignal;
  /**
   * Call it just before you change something without asking first, like saving a note. From then on
   * the work is never stopped, and people aren't told that it was.
   */
  onChange(): void;
}

export type WorkResult =
  /** `note` is shown beside it, where the app can show text: a source, for example. */
  | { kind: 'answer'; text: string; note?: string | null }
  /** Only a yes from the person who asked may go on from here. */
  | { kind: 'needs_approval'; text: string }
  | { kind: 'needs_answer'; text: string }
  /** It won't be done, and this says why. */
  | { kind: 'refused'; text: string }
  | { kind: 'failed' };

export interface Worker {
  run(work: Work): Promise<WorkResult>;
  /** What to call this person. Null when nothing may be done for them here and now. */
  nameOf(asker: string): string | null;
  /** After a failure, offers to do it later. A yes comes back as `later` work. */
  offersLater?: boolean;
}

/** A line someone said to the assistant. */
export interface Heard {
  /** Without the name at its start. */
  text: string;
  /** The same, also without a first word that is probably the name, badly misheard. */
  words: string;
  /** They said the name, or a model could tell that they meant it. */
  isCalled: boolean;
  /** False when others were heard too, so the words may not be theirs. */
  alone: boolean;
}

/** `maybe` is any other answer: only the worker can tell what it asks for. */
export type Meaning = 'yes' | 'no' | 'maybe';

/** A `remark` is for the others there, though it came right after the assistant asked something. */
export type LineMeaning = Meaning | 'remark';

export interface BackgroundDeps {
  worker: Worker;
  name: Pick<NameMatcher, 'saysYes'>;
  /** What to say first for it to listen. Null when it always does. */
  callName: string | null;
  limits: VoiceLimits['background'];
  phrases: VoicePhrases;
  /** Nobody is talking, the assistant included. */
  isQuiet(): boolean;
  /** False when what it says would only be shown. */
  isHeard(): boolean;
  /** Says it, and listens to that person for a moment once they heard it. */
  say(text: string, to: string | null, onEnd?: (heard: boolean) => void): void;
  /** Left out where there is nowhere to show text, as on the phone. */
  show?(text: string): Promise<boolean>;
  log: VoiceLog;
}

export interface Task extends Work {
  id: number;
  /** All they asked for so far, with the details they gave since. */
  request: string;
  /** Goes up each time the listeners change. What was found for one audience isn't for the next. */
  audience: number;
  firstName: string;
  abort: AbortController;
  /** What it asked them, when this is what they answered. */
  answers: Awaited['kind'] | null;
  /** They agreed to a change, or it makes one without asking. It is never cancelled. */
  mayChange: boolean;
  /** They asked for quiet meanwhile, so what comes of it is shown, where it can be. */
  onlyShown: boolean;
}

/** What it waits to hear from someone. */
export interface Awaited extends Pick<Task, 'asker' | 'topic' | 'request' | 'thread'> {
  kind: 'approval' | 'question' | 'later';
  at: number;
}

/** Something to say at the next pause. */
export interface Ready {
  /** The task it came of. Null when it came of none. */
  taskId: number | null;
  text: string;
  note: string | null;
  /** Null when it is for everyone. */
  to: string | null;
  since: number;
  awaited: Awaited | null;
  /** It didn't reach them before, so this is the last time. */
  again: boolean;
  /** It isn't said out loud, where it can be shown. */
  onlyShown: boolean;
  /** What to say instead once the listeners changed, who may not hear the rest. */
  forNewcomers: string | null;
}
