import type { Dataset } from '../../common/types/dataset.ts';
import type { RecordCheck } from '../../judges/types/memory.ts';
import type { MemoryQuality, RecallResult } from '../types/quality.ts';
import type { EvidenceMap } from '../types/run.ts';

// How good the memory itself is, before any question is asked.

/** Traps remembered, updates followed, and records the judge called wrong. */
export function qualityOf(
  dataset: Pick<Dataset, 'labels'>,
  map: EvidenceMap,
  current: ReadonlySet<string>,
  checks: readonly RecordCheck[],
): MemoryQuality {
  const labels = [...dataset.labels.values()].flat();
  const traps = labels.filter(({ trap }) => trap);
  const updates = labels.filter(({ replaces }) => replaces !== undefined);

  const isRemembered = (label: string) => recordsOf(map, label).length > 0;
  const isCurrent = (label: string) => recordsOf(map, label).some((id) => current.has(id));

  return {
    traps: {
      total: traps.length,
      remembered: idsOf(traps.filter(({ id }) => isRemembered(id))),
    },
    updates: {
      total: updates.length,
      right: idsOf(
        updates.filter(
          ({ id, replaces }) => isCurrent(id) && replaces !== undefined && !isCurrent(replaces),
        ),
      ),
    },
    records: {
      total: checks.length,
      wrong: checks.filter((check) => !check.true).map(({ recordId }) => recordId),
      wrongPerson: checks.filter((check) => !check.rightPerson).map(({ recordId }) => recordId),
    },
  };
}

/** Extraction recall: a label is found when some record expresses it. */
export const recallOf = (dataset: Dataset, map: EvidenceMap): RecallResult[] =>
  [...dataset.labels].map(([meeting, all]) => {
    const labels = all.filter(({ trap }) => !trap);
    const found = labels.filter(({ id }) => recordsOf(map, id).length > 0);
    return { meeting, labels: labels.length, found: idsOf(found) };
  });

const recordsOf = (map: EvidenceMap, label: string) => map.get(label) ?? [];

const idsOf = (labels: ReadonlyArray<{ id: string }>) => labels.map(({ id }) => id);
