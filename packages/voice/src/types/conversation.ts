import type { VoiceLimits } from '../common/limits.ts';
import type { VoiceLog } from '../common/log.ts';
import type { VoicePhrases } from '../common/phrases.ts';
import type { AnswerDeps, SearchResult } from './answer.ts';
import type { HandedOver, Worker } from './background.ts';
import type { Listeners, Turn } from './hearing.ts';

export type PlaybackEvent = 'started' | 'ended' | 'stopped' | 'heldBack' | 'lost';

export interface Conversation {
  /** What speech to text heard. It is taken as said by the last person who started to talk. */
  turn(turn: Turn): void;
  /** Someone started or stopped talking. In a group, call it for each person. */
  speech(speakerId: string, speaking: boolean): void;
  /** Sound from text to speech, passed on when it may be heard. */
  audio(sound: Uint8Array): void;
  /** Text to speech made all the sound of one `say`. */
  spoken(): void;
  /**
   * The assistant began to be heard, went quiet, or was stopped. It may go quiet only because the next
   * sound is late. `heldBack` is when sound came and waits until a noise is over. `lost` is when the
   * line dropped: what was on its way won't be heard.
   */
  playback(event: PlaybackEvent): void;
  /** All sound before this mark was heard. */
  played(id: number): void;
  /** How long someone has talked over the assistant. */
  talkedOver(voicedMs: number): void;
  /**
   * Someone came. What was found, asked or worked on for the people before is dropped. `ready`
   * resolves once a search may be done for everyone here now.
   */
  listenersChanged(ready?: Promise<void>): void;
  /**
   * Nobody can tell who is here any more, often because it just ended. What was asked for is still
   * finished, and nothing more is said of it.
   */
  listenersUnknown(): void;
  /**
   * Someone left, maybe in the middle of a sentence. There may be more to find for the others, once
   * `ready` resolves.
   */
  left(speakerId: string, ready?: Promise<void>): void;
  /** The same people may hear more than before, once `ready` resolves. */
  mayHearMore(ready: Promise<void>): void;
  close(): void;
}

export interface ConversationOptions<Found extends SearchResult>
  extends Pick<
    AnswerDeps<Found>,
    'search' | 'answer' | 'speech' | 'output' | 'onAsked' | 'onAnswered' | 'onFailed' | 'onEnded'
  > {
  listeners: Listeners;
  /** Takes on what is more than a quick answer. Without one, never answer with `handOver`. */
  worker?: Worker;
  /**
   * Shows text beside the voice, like a meeting's chat. Left out where there is nowhere to.
   * False when it didn't get there.
   */
  show?(text: string): Promise<boolean>;
  onHandedOver?(request: HandedOver): void;
  /** Everything it says or shows that isn't an answer: useful to the next question. */
  onSaid?(text: string): void;
  phrases?: Partial<VoicePhrases>;
  limits?: { [Part in keyof VoiceLimits]?: Partial<VoiceLimits[Part]> };
  log?: VoiceLog;
}
