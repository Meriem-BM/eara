import type { ChatRef } from '../../contracts/conversation.ts';
import type { Scope } from '../../domain/conversation/people.ts';

// How long a company's conversations are kept, who gets their data, and who leaves.

/** Days conversations and answers are kept. Null keeps them for good. */
export type KeepDays = 90 | 365 | null;

export interface PrivacyControls {
  keepDays(scope: Scope): Promise<KeepDays>;
  /** Owner only: anyone else gets `forbidden`. */
  setKeepDays(scope: Scope, days: KeepDays): Promise<void>;
  /**
   * Emails the asker their own data. `duplicate` when they asked within the hour. If it
   * can't be sent, they are told in `askedIn`.
   */
  sendExport(scope: Scope, now: Date, askedIn: ChatRef | null): Promise<'queued' | 'duplicate'>;
  /**
   * Owner only. They lose access at once and are emailed their data. What only they could
   * see is erased some time after that was sent. Groups they linked go on in the owner's
   * name. `not_found` for anyone who isn't another member.
   */
  removeMember(scope: Scope, personId: string, now: Date, askedIn: ChatRef | null): Promise<void>;
}

/** What is due to be erased, across every workspace: ids only. */
export interface ExpiryDirectory {
  /** Workspaces that keep conversations for a limited time. */
  limited(): Promise<{ workspaceId: string; keepDays: number }[]>;
  /** People who left, sent their own data before then, whose data is still there. */
  removedBefore(before: Date): Promise<{ workspaceId: string; personId: string }[]>;
}

/** What people who left were promised and don't have yet: their own data, by email. */
export interface OwedExports {
  /** False once it was sent, or they came back. */
  isOwed(scope: Scope): Promise<boolean>;
  /** The time until the rest of theirs is erased starts here. */
  sent(scope: Scope, at: Date): Promise<void>;
  /** Queues each one still owed again, once a day. */
  queueAgain(now: Date): Promise<void>;
}
