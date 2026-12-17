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
import { describeSource } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

/** GET /records returns at most this many, newest first. */
const RECORD_LIST_LIMIT = 200;

export interface RecordListFilter {
  kind: RecordKind | null;
  entityName: string | null;
  includeHistory: boolean;
  /** Held by one of these people (a commitment's owner). */
  heldBy?: PeopleRef;
  /** Due on or before this day; records with no due date are left out. */
  dueBy?: Date;
  commitmentState?: CommitmentState;
  /** As things stood then; now when left out. */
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

/** How much the asker can see, and what's still promised; `today` is their calendar day. */
export function recordCounts(deps: Deps, scope: Scope, today: Date): Promise<RecordCounts> {
  return deps.scopedStore.withScope(scope, (tx) => tx.countRecords(today));
}

/** The visible versions of a record's chain, oldest first. Invisible = not_found, like threads. */
export function recordHistory(deps: Deps, scope: Scope, recordId: string): Promise<RecordHistory> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const [record] = await tx.getRecords([recordId], null);
    if (record === undefined) throw new EaraError('not_found', 'record not found');
    const versions = await tx.listChainVersions([record.chainId], null);
    const sources = await tx.listRecordSources(versions.map((version) => version.id));
    const threadIds = [...new Set(sources.map((source) => source.episode.threadId))];
    const threads = new Map((await tx.listVisibleThreads(threadIds)).map((t) => [t.id, t]));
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

async function currentIds(tx: ScopedTx, records: readonly MemoryRecord[]): Promise<Set<string>> {
  return new Set(
    await tx.filterCurrent(
      records.map((record) => record.id),
      null,
    ),
  );
}

/** Leaves out valid_to, the version number and the audience: see RecordView. */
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
    validFrom: record.validFrom,
    recordedAt: record.recordedAt,
    confidence: record.confidence,
    current,
  };
}
