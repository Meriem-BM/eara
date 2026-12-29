import type { CommitmentState, PeopleRef, RecordKind } from '@eara/core';

export interface BriefingQuery {
  /** Promises due on this day or before it. */
  dueBy: Date;
  /** Decisions that changed since then. */
  changedSince: Date;
}

export interface RecordListFilter {
  kind: RecordKind | null;
  entityName: string | null;
  includeHistory: boolean;
  /** Held by one of these people (a commitment's owner). */
  heldBy?: PeopleRef;
  /** Due on or before this day. Records with no due date are left out. */
  dueBy?: Date;
  commitmentState?: CommitmentState;
  /** How things stood then. Now, when it is left out. */
  asOf?: Date;
}
