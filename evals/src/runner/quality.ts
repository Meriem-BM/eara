import type { Dataset } from '../datasets/company/dataset.ts';
import type { RecordCheck } from '../judge/judge.ts';
import type { MemoryQuality, RecallResult } from '../scoring/metrics.ts';
import type { EvidenceMap } from './cache.ts';

// How good the memory itself is, before any question is asked.

/** Traps remembered, updates followed, and records the judge called wrong. */
export function qualityOf(
  dataset: Pick<Dataset, 'labels'>,
  map: EvidenceMap,
  current: ReadonlySet<string>,
  checks: readonly RecordCheck[],
): MemoryQuality {
  const labels = [...dataset.labels.values()].flat();
  const recordsOf = (label: string) => map.get(label) ?? [];
  const isCurrent = (id: string) => current.has(id);
  const traps = labels.filter((label) => label.trap);
  const updates = labels.filter((label) => label.replaces !== undefined);
  return {
    traps: {
      total: traps.length,
      remembered: traps.filter(({ id }) => recordsOf(id).length > 0).map(({ id }) => id),
    },
    updates: {
      total: updates.length,
      right: updates
        .filter(
          ({ id, replaces }) =>
            recordsOf(id).some(isCurrent) &&
            replaces !== undefined &&
            !recordsOf(replaces).some(isCurrent),
        )
        .map(({ id }) => id),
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
    const found = labels.filter(({ id }) => (map.get(id) ?? []).length > 0);
    return { meeting, labels: labels.length, found: found.map(({ id }) => id) };
  });
