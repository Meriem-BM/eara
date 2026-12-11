import type { AsOf } from '@eara/core';
import { RECORD_COLUMNS } from '../mappers.ts';
import type { ScopedTransaction } from '../scope.ts';

export const liveRecordsFor = (trx: ScopedTransaction, workspaceId: string) =>
  trx
    .selectFrom('records as r')
    .select(RECORD_COLUMNS.map((column) => `r.${column}` as const))
    .where('r.workspace_id', '=', workspaceId)
    .where('r.retracted_at', 'is', null);

// RLS must hide replacements the asker cannot see, even if they set valid_to.
export const currentRecordsFor = (trx: ScopedTransaction, workspaceId: string, asOf: AsOf) => {
  const inView = liveRecordsFor(trx, workspaceId);
  const bounded =
    asOf === null
      ? inView
      : inView.where('r.valid_from', '<=', asOf).where('r.recorded_at', '<=', asOf);
  return bounded.where((eb) => {
    const newer = eb
      .selectFrom('records as n')
      .select('n.id')
      .whereRef('n.chain_id', '=', 'r.chain_id')
      .whereRef('n.version', '>', 'r.version')
      .where('n.retracted_at', 'is', null);
    const replacedBy = eb
      .selectFrom('record_edges as e')
      .innerJoin('records as s', 's.id', 'e.from_id')
      .select('e.from_id')
      .whereRef('e.to_id', '=', 'r.id')
      .where('e.kind', '=', 'supersedes')
      .where('s.retracted_at', 'is', null);
    return eb.and([
      eb.not(
        eb.exists(
          asOf === null
            ? newer
            : newer.where('n.valid_from', '<=', asOf).where('n.recorded_at', '<=', asOf),
        ),
      ),
      eb.not(
        eb.exists(
          asOf === null
            ? replacedBy
            : replacedBy.where('s.valid_from', '<=', asOf).where('s.recorded_at', '<=', asOf),
        ),
      ),
    ]);
  });
};
