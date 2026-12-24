import type { Scope } from '../../domain/conversation/people.ts';

// The assistant's own calendar (the invitations it got, the bots booked for them)
// and the calendars members connect. Events are never stored: only the invitation
// files sent to the assistant, and the access to read a member's calendar.

export interface SavedInvitation {
  /** The event's UID, shared by every update of it. */
  uid: string;
  /** The invitation's calendar text, every change so far merged in. */
  ics: string;
  /** False once the whole event was cancelled. */
  active: boolean;
}

/**
 * Invitations to the assistant, workspace-wide. The first member who sent one is its
 * inviter. Once they left, the next member to send it is.
 */
export interface MeetingInviteStore {
  get(scope: Scope, uid: string): Promise<{ id: string; ics: string } | null>;
  save(scope: Scope, invitation: SavedInvitation): Promise<{ id: string }>;
  /**
   * Reads what is stored for the UID and saves what `change` makes of it, one update of
   * a UID at a time: two emails about one meeting never overwrite each other. `change`
   * returning null saves nothing. An invitation whose inviter left reads as not stored.
   */
  update(
    scope: Scope,
    uid: string,
    change: (stored: string | null) => Promise<SavedInvitation | null>,
  ): Promise<'saved' | 'unchanged'>;
}

export interface ActiveInvitation {
  workspaceId: string;
  inviteId: string;
  /** Who joins the meeting's memory: the member who first invited the assistant. */
  inviterId: string;
  ics: string;
  /** False once cancelled, or once its inviter left: only its bots are left to remove. */
  active: boolean;
}

/**
 * The worker's view across workspaces: every active invitation, and the others that
 * still have a bot booked after `now` (to remove).
 */
export interface MeetingInviteDirectory {
  invitesToBook(now: Date): Promise<ActiveInvitation[]>;
  /** In each company that has that meeting, the member who invited the assistant to it. */
  invitersOf(uid: string): Promise<Scope[]>;
}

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

export interface CalendarAccount {
  /** The Google account's address. */
  email: string;
  refreshToken: string;
  /** Revoked: Google refused the token. The person has to connect again. */
  status: 'active' | 'revoked';
  /** Granted adding events, not only reading them. */
  canWrite: boolean;
}

/** A member's own connected calendar (Google). Nobody else can read it. */
export interface CalendarAccountStore {
  get(scope: Scope): Promise<CalendarAccount | null>;
  /** Connects, or reconnects (active again, with the new token). */
  save(
    scope: Scope,
    account: { email: string; refreshToken: string; canWrite: boolean },
  ): Promise<void>;
  markRevoked(scope: Scope): Promise<void>;
  remove(scope: Scope): Promise<void>;
}
