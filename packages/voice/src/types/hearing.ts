export type TurnEvent =
  | 'StartOfTurn'
  | 'Update'
  /** Probably done: an answer is prepared, but nobody hears it yet. */
  | 'EagerEndOfTurn'
  /** Not done after all: what was prepared is dropped. */
  | 'TurnResumed'
  | 'EndOfTurn';

/** What speech to text heard. The transcript is the turn so far, not only the new words. */
export interface Turn {
  event: TurnEvent;
  transcript: string;
}

export interface AssistantName {
  /** One word. */
  name: string;
  /** Ways speech to text misspells it, for one word in lower case. */
  soundsLike?: RegExp;
}

/** Judges a line the name wasn't heard in: it may have been misheard. */
export type AddressCheck = (input: {
  /** The lines just before, oldest first: context only. */
  recent: readonly string[];
  line: string;
}) => Promise<boolean>;

/**
 * `one-to-one`: a call with one person, so every line is for the assistant. `group`: it answers when
 * called by name, and then listens to that person for a while.
 */
export type Listeners =
  | { kind: 'one-to-one' }
  | {
      kind: 'group';
      assistant: AssistantName;
      /** The people there, kept up to date: one called Nora is not a misheard Nova. */
      names: ReadonlySet<string>;
      check?: AddressCheck;
    };

export type FloorEvent =
  | { kind: 'line'; speakerId: string; text: string; final: boolean }
  /** Who started or stopped talking. A platform's "stopped" may come late. */
  | { kind: 'speech'; speakerId: string; speaking: boolean }
  /** This much sound over the assistant. It may be a voice, or a noise. */
  | { kind: 'talkedOver'; voicedMs: number }
  | { kind: 'addressedByCheck'; speakerId: string }
  /** The assistant said something to this person, and waits for what they say next. */
  | { kind: 'spokeTo'; speakerId: string }
  | { kind: 'agentSpeaking'; speaking: boolean }
  | { kind: 'tick' };

export type FloorAction =
  | { kind: 'open'; addresser: string }
  | { kind: 'close' }
  /** People went on among themselves. An answer on its way still comes. */
  | { kind: 'release' }
  /** Someone talks over it. */
  | { kind: 'stopSpeaking' }
  /** Someone asked it to be quiet. */
  | { kind: 'toldToStop' };
