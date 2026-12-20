import type { BriefingFacts, RecordEdge, RecordView, Scope } from '@eara/core';
import type { ReadDeps } from '../deps.ts';
import { toView } from './records.ts';

/** Far more than a briefing shows; it says how many it left out. */
const FACTS_LIMIT = 100;

export interface BriefingQuery {
  /** Promises due on or before this day, however late. */
  dueBy: Date;
  /** Decisions replaced since then. */
  changedSince: Date;
}

/** What a briefing is made of, all read at once in the scope of the person it is for. */
export function briefingFacts(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  { dueBy, changedSince }: BriefingQuery,
): Promise<BriefingFacts> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const promises = await tx.listRecords({
      kind: 'commitment',
      entityName: null,
      includeHistory: false,
      commitmentState: 'open',
      dueBy,
      limit: FACTS_LIMIT,
    });
    const replaced = await tx.listReplacedDecisions(changedSince, FACTS_LIMIT);
    const contradicting = await tx.listOpenContradictions(FACTS_LIMIT);
    const ids = [...replaced, ...contradicting].flatMap((edge) => [edge.fromId, edge.toId]);
    const records = new Map(
      (await tx.getRecords([...new Set(ids)], null)).map((record) => [record.id, record]),
    );
    const pairs = (edges: readonly RecordEdge[]): { from: RecordView; to: RecordView }[] =>
      edges.flatMap((edge) => {
        const from = records.get(edge.fromId);
        const to = records.get(edge.toId);
        return from === undefined || to === undefined
          ? []
          : [{ from: toView(from, true), to: toView(to, edge.kind === 'contradicts') }];
      });
    return {
      promises: promises.map((record) => toView(record, true)),
      changes: pairs(replaced).map(({ from, to }) => ({ before: to, after: from })),
      conflicts: pairs(contradicting).map(({ from, to }) => ({ a: from, b: to })),
    };
  });
}
