import {
  type Clock,
  EaraError,
  LimitReached,
  type QuestionCounter,
  type QuestionCounts,
  type QuestionLimit,
  type Scope,
  type WebLookupCounter,
} from '@eara/core';

// How much one run may do, and how many questions people may ask.

/** How many questions people may ask per minute and per day. */
export interface QuestionLimits {
  perMinute: number;
  perPerson: number;
  perCompany: number;
  overall: number;
}

/** Throws `LimitReached` when the asker has to wait. */
export type MayAsk = (scope: Scope) => Promise<void>;

/**
 * Every answer costs money, so there is a limit. Questions sent at the same moment can go
 * slightly over it, which is fine.
 */
export const createMayAsk =
  (counter: QuestionCounter, clock: Clock, limits: QuestionLimits): MayAsk =>
  async (scope) => {
    const reached = limitReached(await counter.count(scope, clock.now()), limits);
    if (reached !== null) throw new LimitReached(reached);
  };

/** Throws when the company has to wait until tomorrow. */
export type MayLookUp = (scope: Scope) => Promise<void>;

/** Web lookups cost credits that every company shares. Two at once can go slightly over. */
export const createMayLookUp =
  (counter: WebLookupCounter, clock: Clock, perDay: number): MayLookUp =>
  async (scope) => {
    if ((await counter.today(scope, clock.now())) < perDay) return;
    throw new EaraError(
      'limit_reached',
      'The company has used all its web lookups for today. There are more after midnight UTC.',
    );
  };

export function limitReached(counts: QuestionCounts, limits: QuestionLimits): QuestionLimit | null {
  if (counts.everyoneToday >= limits.overall) return 'everyone';
  if (counts.companyToday >= limits.perCompany) return 'company';
  if (counts.today >= limits.perPerson) return 'person';
  if (counts.lastMinute >= limits.perMinute) return 'minute';
  return null;
}
