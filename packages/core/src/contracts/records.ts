import { z } from 'zod';

import { CommitmentState, RecordAttrs, RecordKind } from '../domain/memory/records.ts';
import { CitationSource } from './ask.ts';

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

export const SourceView = CitationSource.extend({ quote: z.string().nullable() });
export type SourceView = z.infer<typeof SourceView>;

/** GET /records/:id/history: the visible versions, oldest first, each with its sources. */
export const RecordHistory = z.object({
  chainId: z.uuid(),
  versions: z.array(RecordView.extend({ sources: z.array(SourceView) })),
});
export type RecordHistory = z.infer<typeof RecordHistory>;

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
  /** Open promises with a due day, up to the day asked about; late ones included. */
  promises: RecordView[];
  /** Decisions replaced since the time asked about, newest first. */
  changes: { before: RecordView; after: RecordView }[];
  /** Current records that contradict each other, unsettled, newest first. */
  conflicts: { a: RecordView; b: RecordView }[];
}

/** A project as it stands for the asker: what's current, what's promised, what conflicts. */
export const ProjectState = z.object({
  project: z.string(),
  /** Current records about the project, apart from open commitments. */
  records: z.array(RecordView),
  openCommitments: z.array(RecordView),
  /** Unresolved contradictions between two of its current records. */
  contradictions: z.array(z.object({ a: RecordView, b: RecordView })),
});
export type ProjectState = z.infer<typeof ProjectState>;
