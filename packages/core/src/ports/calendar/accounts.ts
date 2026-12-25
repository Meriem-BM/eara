import type { Scope } from '../../domain/conversation/people.ts';

// The calendars members connect. Only the access is stored, never the events.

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
