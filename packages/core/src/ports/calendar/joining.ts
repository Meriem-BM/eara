import type { Scope } from '../../domain/conversation/people.ts';

// Going to a meeting right away, from its link.

export interface MeetingJoiner {
  /** The first link in the text to a meeting Eara can join, or null. */
  linkIn(text: string): string | null;
  /** Whether the company has used all its meeting time for today. Asked before joining. */
  timeIsUp(scope: Scope): Promise<boolean>;
  /** `key` names this request, so we can find out later whether it went through. */
  join(scope: Scope, meeting: { link: string; title: string; key: string }): Promise<void>;
  joined(key: string): Promise<boolean>;
}
