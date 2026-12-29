import type { MeetingIndex } from '../../common/types/database.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import { keyOf, loadSaved, save } from '../../common/utils/saved-files.ts';
import type { Judge } from '../../judges/types/memory.ts';
import { EvidenceFile } from '../schemas/saved-files.ts';
import type { EvidenceMap } from '../types/run.ts';

// Which stored records express each hand label: judged once per ingest, then saved.

/** Judged again for a new ingest, judge or set of labels. */
export const evidenceKey = (
  ingestKey: string,
  judgeVersion: string,
  labels: Dataset['labels'],
): string => keyOf(JSON.stringify({ ingestKey, judgeVersion, labels: [...labels] }));

/** A run that ingested has new record ids, so an earlier map would point at records that are gone. */
export function evidencePlan(run: {
  ingested: boolean;
  cached: boolean;
  recall: boolean;
}): 'reuse' | 'judge' | 'skip' {
  if (run.cached && !run.ingested) return 'reuse';
  return run.recall ? 'judge' : 'skip';
}

export async function judgeEvidence(
  judge: Pick<Judge, 'matchLabels'>,
  { labels: labelsByMeeting }: Pick<Dataset, 'labels'>,
  { recordsByMeeting }: Pick<MeetingIndex, 'recordsByMeeting'>,
): Promise<EvidenceMap> {
  const map: EvidenceMap = new Map(
    [...labelsByMeeting.values()].flat().map((label) => [label.id, []]),
  );
  for (const [meeting, labels] of labelsByMeeting) {
    const records = recordsByMeeting.get(meeting) ?? [];
    if (records.length === 0) continue;
    // Not which ones are traps: the judge must not know.
    const shown = labels.map(({ id, kind, description }) => ({ id, kind, description }));
    const matches = await judge.matchLabels(shown, records);
    for (const { labelId, recordIds } of matches) map.set(labelId, recordIds);
  }
  return map;
}

const fileFor = (key: string) => `evidence-${key}.json`;

export function loadEvidence(key: string, dir?: string): EvidenceMap | null {
  const saved = loadSaved(fileFor(key), EvidenceFile, dir);
  return saved === null ? null : new Map(Object.entries(saved.labels));
}

export const saveEvidence = (key: string, map: EvidenceMap, dir?: string): void =>
  save(fileFor(key), { labels: Object.fromEntries(map) }, dir);
