import type { BriefingCandidate } from '@eara/core';
import { localTime } from '../common/utils/time.ts';

/** The local day a briefing is owed for, or null: too early there, or already sent. */
export function dayOwed(candidate: BriefingCandidate, now: Date): string | null {
  const { date, hour } = localTime(now, candidate.timezone);
  const tooEarly = hour < candidate.briefingHour;
  const alreadySent = candidate.lastBriefingOn === date;
  return tooEarly || alreadySent ? null : date;
}
