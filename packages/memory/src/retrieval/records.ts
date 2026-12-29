import {
  type CommitmentState,
  EaraError,
  type MemoryRecord,
  type PeopleRef,
  type RecordCounts,
  type RecordHistory,
  type RecordKind,
  type RecordView,
  type Scope,
  type ScopedTx,
} from '@eara/core';
import { describeSource, threadsOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

/** The most records a list returns, the newest first. */
const RECORD_LIST_LIMIT = 200;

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

type Deps = Pick<ReadDeps, 'scopedStore'>;

export function listRecords(
  deps: Deps,
  scope: Scope,
  filter: RecordListFilter,
): Promise<RecordView[]> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const records = await tx.listRecords({ ...filter, limit: RECORD_LIST_LIMIT });
    const current = filter.includeHistory ? await currentIds(tx, records) : null;
    return records.map((record) => toView(record, current?.has(record.id) ?? true));
  });
}

/** Counts what the asker can see, and the promises still open. `today` is their own day. */
export function recordCounts(deps: Deps, scope: Scope, today: Date): Promise<RecordCounts> {
  return deps.scopedStore.withScope(scope, (tx) => tx.countRecords(today));
}

/** Every version of a record the asker can see, oldest first. */
export function recordHistory(deps: Deps, scope: Scope, recordId: string): Promise<RecordHistory> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const [record] = await tx.getRecords([recordId], null);
    if (record === undefined) throw new EaraError('not_found', 'record not found');
    const versions = await tx.listChainVersions([record.chainId], null);
    const sources = await tx.listRecordSources(versions.map((version) => version.id));
    const threads = await threadsOf(
      tx,
      sources.map(({ episode }) => episode),
    );
    const current = await currentIds(tx, versions);

    return {
      chainId: record.chainId,
      versions: versions.map((version) => ({
        ...toView(version, current.has(version.id)),
        sources: sources
          .filter((source) => source.recordId === version.id)
          .map((source) => ({
            ...describeSource(source.episode, threads, source.charStart),
            quote: source.quote,
          })),
      })),
    };
  });
}

/** Which of these records the asker sees as current. */
export async function currentIds(
  tx: ScopedTx,
  records: readonly MemoryRecord[],
): Promise<Set<string>> {
  return new Set(
    await tx.filterCurrent(
      records.map((record) => record.id),
      null,
    ),
  );
}

/** Leaves out its end date, version and audience, which could tell of changes they can't see. */
export function toView(record: MemoryRecord, current: boolean): RecordView {
  return {
    id: record.id,
    kind: record.kind,
    content: record.content,
    attrs: record.attrs,
    assertedBy: record.assertedBy,
    heldBy: record.heldBy,
    commitmentState: record.commitmentState,
    chainId: record.chainId,
    saidAt: record.saidAt,
    recordedAt: record.recordedAt,
    confidence: record.confidence,
    current,
  };
}
