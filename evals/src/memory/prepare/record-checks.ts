import type { MeetingIndex, MeetingRecord } from '../../common/types/database.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import { keyOf, loadSaved, save } from '../../common/utils/saved-files.ts';
import type { Judge, RecordCheck } from '../../judges/types/memory.ts';
import { ChecksFile } from '../schemas/saved-files.ts';

// What the judge says of each stored record, against its meeting: asked once per ingest, then saved.

/** Judged again for a new ingest or judge. */
export const checksKey = (ingestKey: string, judgeVersion: string): string =>
  keyOf(JSON.stringify({ ingestKey, judgeVersion }));

export async function judgeRecords(
  judge: Pick<Judge, 'checkRecords'>,
  { meetings }: Pick<Dataset, 'meetings'>,
  { recordsByMeeting }: Pick<MeetingIndex, 'recordsByMeeting'>,
): Promise<RecordCheck[]> {
  const ids = meetings.map(({ externalId }) => externalId);
  const recordsOf = firstMeetingOf(ids, recordsByMeeting);
  const checks: RecordCheck[] = [];
  for (const meeting of meetings) {
    const records = recordsOf.get(meeting.externalId) ?? [];
    if (records.length > 0) checks.push(...(await judge.checkRecords(meeting, records)));
  }
  return checks;
}

/** Each record under the first meeting it came from: "I sent it" doesn't make "will send it" wrong. */
export function firstMeetingOf(
  meetings: readonly string[],
  recordsByMeeting: ReadonlyMap<string, readonly MeetingRecord[]>,
): Map<string, MeetingRecord[]> {
  const seen = new Set<string>();
  return new Map(
    meetings.map((meeting) => {
      const records = (recordsByMeeting.get(meeting) ?? []).filter(({ id }) => !seen.has(id));
      for (const { id } of records) seen.add(id);
      return [meeting, records];
    }),
  );
}

const fileFor = (key: string) => `checks-${key}.json`;

export const loadChecks = (key: string): RecordCheck[] | null =>
  loadSaved(fileFor(key), ChecksFile);

export const saveChecks = (key: string, checks: readonly RecordCheck[]): void =>
  save(fileFor(key), checks);
