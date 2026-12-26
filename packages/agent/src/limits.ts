import {
  type AgentSurface,
  type Clock,
  EaraError,
  LimitReached,
  type QuestionCounter,
  type QuestionCounts,
  type QuestionLimit,
  type Scope,
  type WebLookupCounter,
} from '@eara/core';
import type { Limits } from '@eara/runtime';

// How much one run may do, and how many questions people may ask.

/** People wait only a few seconds in a chat. An email can take longer, so it may look further. */
export const LIMITS: Readonly<Record<AgentSurface, Limits>> = {
  chat: {
    maxSteps: 6,
    timeMs: 20_000,
    maxCallsPerStep: 4,
    maxToolCalls: 16,
    maxTokens: 100_000,
    maxCostUsd: 0.05,
    contextTokens: 24_000,
    resultChars: 12_000,
    reserveMs: 5_000,
    stallSteps: 2,
    maxRetries: 3,
  },
  email: {
    maxSteps: 10,
    timeMs: 90_000,
    maxCallsPerStep: 4,
    maxToolCalls: 32,
    maxTokens: 200_000,
    maxCostUsd: 0.1,
    contextTokens: 48_000,
    resultChars: 24_000,
    reserveMs: 20_000,
    stallSteps: 3,
    maxRetries: 6,
  },
};

/** Nobody types faster than this, so more is probably a script. */
export const QUESTIONS_PER_MINUTE = 10;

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
