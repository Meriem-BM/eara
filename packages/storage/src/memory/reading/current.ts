import type { AsOf } from '@eara/core';
import { RECORD_COLUMNS } from '../../common/constants/columns.ts';
import { columnsOf } from '../../common/utils/rows.ts';
import type { Tx } from '../../database/scope.ts';

/** Every version of the records the person can see, except forgotten ones. */
export const liveRecords = (trx: Tx, workspaceId: string) =>
  trx
    .selectFrom('records as r')
    .select(columnsOf('r', RECORD_COLUMNS))
    .where('r.workspace_id', '=', workspaceId)
    .where('r.retracted_at', 'is', null);

/**
 * Only the latest version the person can see, now or on the day `asOf`. A newer version they
 * can't see changes nothing for them, so we never look at `valid_to`, which would give it away.
 */
export const currentRecords = (trx: Tx, workspaceId: string, asOf: AsOf) => {
  const inView = liveRecords(trx, workspaceId);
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
