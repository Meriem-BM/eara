import { z } from 'zod';
import { CommitmentState, RecordAttrs, RecordKind } from '../domain/memory/records.ts';
import type { CitationSource } from './ask.ts';

// Browsing memory (GET /records, /records/:id/history): records as an asker sees them.

/**
 * A record as shown to an asker. Leaves out what could reveal memory they can't
 * see: valid_to (a private meeting may have closed the version), the version
 * number (gaps show hidden versions) and the audience. `current` is computed from
 * the versions the asker can see.
 */
export const RecordView = z.object({
  id: z.uuid(),
  kind: RecordKind,
  content: z.string(),
  attrs: RecordAttrs,
  assertedBy: z.uuid().nullable(),
  heldBy: z.uuid().nullable(),
  commitmentState: CommitmentState.nullable(),
  chainId: z.uuid(),
  validFrom: z.date(),
  recordedAt: z.date(),
  confidence: z.number(),
  current: z.boolean(),
});
export type RecordView = z.infer<typeof RecordView>;

export interface SourceView extends CitationSource {
  quote: string | null;
}

/** GET /records/:id/history: the visible versions, oldest first, each with its sources. */
export interface RecordHistory {
  chainId: string;
  versions: (RecordView & { sources: SourceView[] })[];
}

/** GET /records/counts: how much the asker can see, as numbers only. */
export const RecordCounts = z.object({
  /** Current records of every kind. */
  current: z.number().int().nonnegative(),
  /** Promises still to do, late ones included. */
  openCommitments: z.number().int().nonnegative(),
  /** Open promises whose due day has passed. */
  lateCommitments: z.number().int().nonnegative(),
});
export type RecordCounts = z.infer<typeof RecordCounts>;

/** What a briefing is made of, as the person briefed can see it. */
export interface BriefingFacts {
  /** Open promises with a due day, up to the day asked about, late ones included. */
  promises: RecordView[];
  /** Decisions replaced since the time asked about, newest first. */
  changes: { before: RecordView; after: RecordView }[];
  /** Current records that contradict each other, unsettled, newest first. */
  conflicts: { a: RecordView; b: RecordView }[];
}

/** What came out of one meeting, as the person reading can see it now. */
export interface MeetingRecap {
  /** Without those that replaced something, which are in `changes`. */
  decisions: RecordView[];
  /** Promises still open. */
  promises: RecordView[];
  changes: { before: RecordView; after: RecordView }[];
}

/** A project as it stands for the asker: what's current, what's promised, what conflicts. */
export interface ProjectState {
  project: string;
  /** Current records about the project, apart from open commitments. */
  records: RecordView[];
  openCommitments: RecordView[];
  /** Unresolved contradictions between two of its current records. */
  contradictions: { a: RecordView; b: RecordView }[];
}
