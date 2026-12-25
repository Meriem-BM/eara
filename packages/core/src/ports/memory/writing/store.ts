import type { AudienceWriting } from './audiences.ts';
import type { EntityWriting } from './entities.ts';
import type { ErasingWriting } from './erasing.ts';
import type { InboxWriting } from './inbox.ts';
import type { MergingWriting } from './merging.ts';
import type { PeopleWriting } from './people.ts';
import type { RecordWriting } from './records.ts';
import type { RunWriting } from './runs.ts';
import type { ThreadWriting } from './threads.ts';

// Writing memory for a whole workspace. This file is `@eara/core/system-store`.
//
// It sees every record in one workspace, whoever may see it, so it is kept out of the main index
// on purpose. dependency-cruiser lets only memory's ingestion and consolidation use it, and the
// storage adapter behind it. No read path can reach it, and what it returns must never go straight
// to a user.

export type {
  AudienceWriting,
  EntityWriting,
  ErasingWriting,
  InboxWriting,
  MergingWriting,
  PeopleWriting,
  RecordWriting,
  RunWriting,
  ThreadWriting,
};

/** One method for each real need of saving, correcting and forgetting. */
export interface SystemTx
  extends PeopleWriting,
    AudienceWriting,
    ThreadWriting,
    InboxWriting,
    EntityWriting,
    MergingWriting,
    RecordWriting,
    ErasingWriting,
    RunWriting {
  readonly workspaceId: string;

  /**
   * Serialises writers in this workspace until the transaction ends, so two ingests can't
   * fork a chain.
   */
  lockWorkspaceForWrite(): Promise<void>;
}

export interface SystemStore {
  withSystemScope<T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>): Promise<T>;
}
