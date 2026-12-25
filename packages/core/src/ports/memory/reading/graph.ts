import type { Episode } from '../../../domain/conversation/threads.ts';
import type { EdgeKind, RecordEdge } from '../../../domain/memory/edges.ts';
import type { MemoryRecord } from '../../../domain/memory/records.ts';
import type { AsOf } from './search.ts';

// Records by id, their versions, their sources and the links between them.

/** A visible source of a visible record, with its episode. */
export interface SourceWithEpisode {
  recordId: string;
  quote: string | null;
  charStart: number | null;
  charEnd: number | null;
  episode: Episode;
}

export interface EdgeQuery {
  recordIds: readonly string[];
  kinds: readonly EdgeKind[];
  asOf: AsOf;
}

export interface GraphReading {
  /** Visible, non-retracted records by id. Any version, but none recorded after `asOf`. */
  getRecords(recordIds: readonly string[], asOf: AsOf): Promise<MemoryRecord[]>;

  /** Those of these records that are current for the asker (at `asOf`), in no order. */
  filterCurrent(recordIds: readonly string[], asOf: AsOf): Promise<string[]>;

  /** Visible edges of these kinds touching any of the records, at either end. */
  listEdges(query: EdgeQuery): Promise<RecordEdge[]>;

  /** Unsettled contradictions between two records current for the asker, newest first. */
  listOpenContradictions(limit: number): Promise<RecordEdge[]>;

  /** What current decisions replaced since then (from the new one to the old), newest first. */
  listReplacedDecisions(since: Date, limit: number): Promise<RecordEdge[]>;

  /** Every visible, non-retracted version of these chains (bounded by `asOf`), oldest first. */
  listChainVersions(chainIds: readonly string[], asOf: AsOf): Promise<MemoryRecord[]>;

  /** The visible sources of these records, oldest episode first. */
  listRecordSources(recordIds: readonly string[]): Promise<SourceWithEpisode[]>;
}
