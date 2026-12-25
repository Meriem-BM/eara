import type { Scope } from '../../domain/conversation/people.ts';

// The bots booked to join those meetings.

export interface BookedOccurrence {
  occurrence: Date;
  /** The link the bot was booked for. */
  link: string;
  /** Null between claiming the occurrence and Recall answering. */
  botId: string | null;
}

/** One bot per occurrence of an invitation. */
export interface MeetingBotStore {
  list(scope: Scope, inviteId: string): Promise<BookedOccurrence[]>;
  /** 'taken' when that occurrence was claimed before. */
  claim(
    scope: Scope,
    inviteId: string,
    occurrence: Date,
    link: string,
  ): Promise<'claimed' | 'taken'>;
  setBot(scope: Scope, inviteId: string, occurrence: Date, botId: string): Promise<void>;
  remove(scope: Scope, inviteId: string, occurrence: Date): Promise<void>;
}
