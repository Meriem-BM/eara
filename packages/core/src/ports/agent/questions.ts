import type { Scope } from '../../domain/conversation/people.ts';

// How many questions were asked, for the daily limits.

/** Questions asked, by the asker, their company and everyone. A day starts at midnight UTC. */
export interface QuestionCounts {
  /** The asker's, in the last minute. */
  lastMinute: number;
  /** The asker's. */
  today: number;
  companyToday: number;
  everyoneToday: number;
}

export interface QuestionCounter {
  count(scope: Scope, now: Date): Promise<QuestionCounts>;
}
