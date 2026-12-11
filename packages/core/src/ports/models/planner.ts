import { z } from 'zod';

import { RecordKind } from '../../domain/memory/records.ts';

// A question turned into a search plan.
// `version` (e.g. "extract@v1/<model>") is saved on what the adapter produces, so
// old output can be traced and re-run.

export const QueryPlan = z.object({
  searchText: z.string().min(1),
  entities: z.array(z.string().min(1)),
  kinds: z.array(RecordKind),
  timeRef: z.object({
    asOf: z.iso.datetime({ offset: true }).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  }),
  /** "What changed", "used to", "originally": also load earlier versions. */
  wantsHistory: z.boolean(),
  /** "What exactly did X say": also search the transcript excerpts. */
  wantsWording: z.boolean(),
});
export type QueryPlan = z.infer<typeof QueryPlan>;

export interface QueryPlanner {
  readonly version: string;
  plan(question: string, now: Date): Promise<QueryPlan>;
}
