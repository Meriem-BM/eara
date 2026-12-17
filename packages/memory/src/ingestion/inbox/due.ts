import type { InboundRow } from '@eara/core';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * The wait after each failed try; the last one repeats. Messages are never given up
 * on: an outage, or a model account out of credit, can last for days.
 */
const WAITS_MS = [30_000, 2 * MINUTE_MS, 10 * MINUTE_MS, HOUR_MS, 6 * HOUR_MS] as const;
const LONGEST_WAIT_MS = 24 * HOUR_MS;

/** From here on messages are tried one by one, so a bad one holds back no other. */
const ALONE_AFTER = 4;

/**
 * Which of a thread's waiting messages to try now, oldest first. Rows come with the
 * fewest tries first: new messages go alone, never in a batch that already failed.
 */
export function dueRows(rows: readonly InboundRow[], now: Date): InboundRow[] {
  const attempts = rows[0]?.attempts ?? 0;
  const due = rows.filter((row) => row.attempts === attempts && isDue(row, now));
  const batch = attempts >= ALONE_AFTER ? due.slice(0, 1) : due;
  return batch.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
}

function isDue({ attempts, triedAt }: InboundRow, now: Date): boolean {
  if (triedAt === null) return true;
  const wait = WAITS_MS[attempts - 1] ?? LONGEST_WAIT_MS;
  return now.getTime() >= triedAt.getTime() + wait;
}
