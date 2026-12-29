import type { CallLog } from '@eara/prompts';
import { indexMeetings, type MeetingIndex, type MeetingRecord } from '../database/meetings.ts';
import type { Company } from '../datasets/company.ts';
import type { Dataset } from '../datasets/load.ts';
import type { RecordCheck } from '../judge/judge.ts';
import type { EvalWiring } from '../wiring.ts';
import {
  checksKey,
  type EvidenceMap,
  evidenceKey,
  evidencePlan,
  loadChecks,
  loadEvidence,
  saveChecks,
  saveEvidence,
} from './cache.ts';
import { type EvalWorkspace, prepareWorkspace } from './workspace.ts';

// What a run needs before its first question.

/** What every question needs, prepared once: the workspace, and which records hold each label. */
export interface EvalSession {
  workspace: EvalWorkspace;
  byName: EvalWorkspace['byName'];
  index: MeetingIndex;
  evidenceMap: EvidenceMap | null;
  /** What the judge said of each record. Null when it wasn't asked. */
  checks: RecordCheck[] | null;
  ingest: EvalWorkspace['ingest'];
  /** Model calls made preparing it: the ingest, and the label judging. */
  ingestCalls: CallLog[];
  labelJudgeCalls: CallLog[];
}

export async function prepareEval(
  wiring: EvalWiring,
  dataset: Dataset,
  company: Pick<Company, 'workspace' | 'askDay' | 'people'>,
  options: { recall: boolean; freshIngest: boolean },
): Promise<EvalSession> {
  const workspace = await prepareWorkspace(wiring, dataset, company, options.freshIngest);
  const { ingest, byName } = workspace;
  const ingestCalls = wiring.takeModelCalls();
  const index = await indexMeetings(wiring.adminUrl, workspace.id);
  const mapKey = evidenceKey(ingest.key, wiring.judge.recallVersion, dataset.labels);
  const cached = loadEvidence(mapKey);
  const plan = evidencePlan({
    ingested: !ingest.reused,
    cached: cached !== null,
    recall: options.recall,
  });
  let evidenceMap: EvidenceMap | null = plan === 'reuse' ? cached : null;
  if (plan === 'judge') {
    evidenceMap = await judgeEvidence(wiring, dataset, index);
    saveEvidence(mapKey, evidenceMap);
  }
  const checks = await recordChecks(wiring, dataset, index, ingest, options.recall);
  const labelJudgeCalls = wiring.takeModelCalls();
  return { workspace, byName, index, evidenceMap, checks, ingest, ingestCalls, labelJudgeCalls };
}

/** Which stored records express each hand label: judged once per ingest and matching model. */
async function judgeEvidence(
  wiring: EvalWiring,
  dataset: Dataset,
  index: MeetingIndex,
): Promise<EvidenceMap> {
  const map: EvidenceMap = new Map();
  for (const [meeting, labels] of dataset.labels) {
    const records = index.recordsByMeeting.get(meeting) ?? [];
    const matches =
      records.length === 0
        ? labels.map((label) => ({ labelId: label.id, recordIds: [] }))
        : await wiring.judge.matchLabels(
            // Not which ones are traps: the judge must not know.
            labels.map(({ id, kind, description }) => ({ id, kind, description })),
            records,
          );
    for (const match of matches) map.set(match.labelId, match.recordIds);
  }
  return map;
}

/** What the judge says of each record, asked once per ingest. */
async function recordChecks(
  wiring: EvalWiring,
  dataset: Dataset,
  index: MeetingIndex,
  ingest: EvalWorkspace['ingest'],
  mayJudge: boolean,
): Promise<RecordCheck[] | null> {
  const key = checksKey(ingest.key, wiring.judge.memoryVersion);
  const saved = ingest.reused ? loadChecks(key) : null;
  if (saved !== null || !mayJudge) return saved;

  const checks: RecordCheck[] = [];
  const ids = dataset.meetings.map(({ externalId }) => externalId);
  const recordsOf = firstMeetingOf(ids, index.recordsByMeeting);
  for (const meeting of dataset.meetings) {
    const records = recordsOf.get(meeting.externalId) ?? [];
    if (records.length > 0) checks.push(...(await wiring.judge.checkRecords(meeting, records)));
  }
  saveChecks(key, checks);
  return checks;
}

/**
 * Each record under the first meeting it came from, with the meetings in order. A later one can
 * be a source too, when a promise is kept: "I sent it" doesn't make "will send it" wrong.
 */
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
