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
