import type { CommitmentState } from '@eara/core';
import { dayStart } from './days.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Overdue is worked out, not stored: still open, and due before today. "Today" is the
 * UTC day the model was given, or the past day asked about, so the two never disagree.
 */
export function dueAndState(
  now: Date,
  { dueBy, state }: { dueBy?: string | undefined; state?: CommitmentState | undefined },
): { dueBy?: Date; commitmentState?: CommitmentState } {
  const asked = dueBy === undefined ? undefined : new Date(dayStart(dueBy));
  if (state !== 'overdue') {
    return {
      ...(asked === undefined ? {} : { dueBy: asked }),
      ...(state === undefined ? {} : { commitmentState: state }),
    };
  }
  const yesterday = new Date(now.getTime() - DAY_MS);
  return {
    dueBy: asked === undefined || asked > yesterday ? yesterday : asked,
    commitmentState: 'open',
  };
}
