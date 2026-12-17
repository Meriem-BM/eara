import { CommitmentState, RecordKind } from '@eara/core';
import { z } from 'zod';
import { api } from './api.ts';

// Only what the dashboard counts; the rest of each record is left out of the parse.
const CurrentRecords = z.object({
  records: z.array(z.object({ kind: RecordKind, commitmentState: CommitmentState.nullable() })),
});

export interface MemorySummary {
  /** Current records the person can see. */
  kept: number;
  /** Promises still to do, late ones included. */
  open: number;
  late: number;
}

/** What the assistant is keeping for the signed-in person, as counts. */
export async function memorySummary(workspaceId: string): Promise<MemorySummary> {
  const { records } = await api(CurrentRecords, '/records', { workspaceId });
  const promises = records.filter((r) => r.kind === 'commitment');
  return {
    kept: records.length,
    open: promises.filter((r) => r.commitmentState === 'open' || r.commitmentState === 'overdue')
      .length,
    late: promises.filter((r) => r.commitmentState === 'overdue').length,
  };
}
