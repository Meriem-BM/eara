import type { MemoryRecord, ProjectState, Scope } from '@eara/core';
import type { ReadDeps } from '../deps.ts';
import { toView } from './records.ts';

/** More than a project needs. If there are more, the oldest are left out. */
const PROJECT_RECORD_LIMIT = 100;

const isOpenCommitment = (record: MemoryRecord) =>
  record.kind === 'commitment' &&
  (record.commitmentState === 'open' || record.commitmentState === 'overdue');

/** Where a project stands, now or at `asOf`, as far as the asker can see. */
export function projectState(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  projectName: string,
  asOf?: Date,
): Promise<ProjectState> {
  return deps.scopedStore.withScope(scope, async (tx) => {
    const records = await tx.listRecords({
      kind: null,
      entityName: projectName,
      includeHistory: false,
      ...(asOf === undefined ? {} : { asOf }),
      limit: PROJECT_RECORD_LIMIT,
    });
    const byId = new Map(records.map((record) => [record.id, record]));
    // These are all current, so a contradiction between two of them still stands.
    const edges = await tx.listEdges({
      recordIds: [...byId.keys()],
      kinds: ['contradicts'],
      asOf: asOf ?? null,
    });
    const contradictions = edges.flatMap((edge) => {
      const a = byId.get(edge.fromId);
      const b = byId.get(edge.toId);
      return edge.resolved || a === undefined || b === undefined
        ? []
        : [{ a: toView(a, true), b: toView(b, true) }];
    });

    return {
      project: projectName,
      records: records.filter((record) => !isOpenCommitment(record)).map((r) => toView(r, true)),
      openCommitments: records.filter(isOpenCommitment).map((record) => toView(record, true)),
      contradictions,
    };
  });
}
