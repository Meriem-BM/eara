import {
  type AgentOperations,
  type CalendarBooking,
  GithubChange,
  type GithubWriter,
  isEaraError,
  type MeetingJoiner,
  type Scope,
} from '@eara/core';
import type { FindByKey, ReconcileDeps } from '../common/types/schedule.ts';

// A change whose call was cut off (the provider didn't answer) stays executing: nobody
// knows whether it happened. The provider is asked, by the operation's key, and the
// operation settled from what it says. Never called again: only looked up.

/** A booking's event, kept as the item the booking itself would have returned. */
export function calendarFinder(booking: Pick<CalendarBooking, 'findByKey'>): FindByKey {
  return async (scope, key) => {
    const event = await booking.findByKey(scope, key);
    if (event === null) return null;
    const text = 'The meeting was booked on the calendar.';
    return { receipt: { receipts: [{ type: 'calendar', id: event.id, text }] } };
  };
}

/** A meeting Eara was sent to from a chat. */
export function joinFinder(meetings: Pick<MeetingJoiner, 'joined'>): FindByKey {
  return async (_scope, key) => {
    if (!(await meetings.joined(key))) return null;
    const text = 'Eara was sent to the meeting.';
    return { receipt: { receipts: [{ type: 'live', id: key, text }] } };
  };
}

/** Our clock and GitHub's may differ by this much. */
const CLOCK_DRIFT_MS = 60_000;

/**
 * An issue or a comment, by what the asker said yes to and when. GitHub keeps no key of ours,
 * so the exact words are what we look for.
 */
export function githubFinders(
  operations: Pick<AgentOperations, 'get'>,
  github: Pick<GithubWriter, 'find'>,
): Readonly<Record<string, FindByKey>> {
  const find: FindByKey = async (scope, key) => {
    const operation = await operations.get(scope, key);
    const change = GithubChange.safeParse(operation?.input);
    if (!change.success || !operation?.decidedAt) return null;
    const since = new Date(operation.decidedAt.getTime() - CLOCK_DRIFT_MS);
    const url = await github.find(scope, change.data, since);
    if (url === null) return null;
    const text = `The change was made on GitHub: ${url}`;
    return { receipt: { receipts: [{ type: 'live', id: url, text }] } };
  };
  return { create_github_issue: find, comment_on_github: find, close_github_issue: find };
}

const untold: FindByKey = async () => null;

/**
 * A change to Eara's own data cut off halfway: it was saved whole or not at all, and
 * nothing says which. It is closed rather than looked for again and again. If asked again,
 * Eara looks at how things are by then.
 */
export const ownFinders: Readonly<Record<string, FindByKey>> = {
  correct_memory: untold,
  forget_memory: untold,
  forget_conversation: untold,
  merge_duplicates: untold,
  split_duplicates: untold,
  set_how_long_to_keep: untold,
  send_my_data: untold,
  remove_member: untold,
};

/** An operation executing this long has had its call time out. */
const STUCK_AFTER_MS = 5 * 60_000;

export async function reconcileOperations(
  deps: ReconcileDeps,
): Promise<{ applied: number; failed: number; left: number }> {
  const now = deps.clock.now();
  const stuck = await deps.reconcile.stuck(new Date(now.getTime() - STUCK_AFTER_MS));
  const counts = { applied: 0, failed: 0, left: 0 };
  for (const operation of stuck) {
    const scope: Scope = { workspaceId: operation.workspaceId, personId: operation.personId };
    const find = deps.finders[operation.tool];
    const found = find === undefined ? undefined : await lookUp(find, scope, operation.id);
    if (found === undefined) {
      counts.left += 1;
      continue;
    }
    const settled: { status: 'applied' | 'failed'; receipt: unknown } =
      found === null
        ? { status: 'failed', receipt: null }
        : { status: 'applied', receipt: found.receipt };
    await deps.operations.settle(scope, operation.id, settled, deps.clock.now());
    counts[settled.status] += 1;
  }
  return counts;
}

/**
 * Undefined when the provider can't say now, or refused this one lookup: asked again next
 * time, and the other operations still go on. Null when it never can (the calendar's
 * sign-in was taken back): nothing will be found, so it settles as failed.
 */
async function lookUp(find: FindByKey, scope: Scope, key: string) {
  try {
    return await find(scope, key);
  } catch (error) {
    if (!isEaraError(error)) throw error;
    return error.code === 'forbidden' || error.code === 'invalid_input' ? null : undefined;
  }
}
